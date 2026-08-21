# Ajaia Docs

A lightweight collaborative document editor — create, format, import, share.

Built as a scoped product slice: rich-text editing, file import, and a real ownership/sharing model over persistent storage, with the authorization logic treated as the part worth getting exactly right.

---

## Live demo

**URL:** https://ajaia-one.vercel.app

No signup. The login screen offers three seeded accounts; pick one, and switch between them with **Switch user** in the header to see the sharing model from both sides.

| Account | What they have |
|---|---|
| **Alice Nguyen** | Owns *Welcome to Ajaia Docs* (shared with Bob and Carol) and a private *Q3 Roadmap Draft* |
| **Bob Osei** | Owns *Meeting Notes — Platform Sync* (shared back with Alice); has Alice's welcome doc shared with him |
| **Carol Diaz** | Owns *Onboarding Checklist* (shared with Alice); has Alice's welcome doc shared with her |

Authentication is **simulated** — an unsigned cookie holding a seeded user id, no passwords. The assignment permits this explicitly, and it keeps the sharing flow demonstrable in about ten seconds.

### Suggested walkthrough

1. Sign in as **Alice** → open *Welcome to Ajaia Docs* → edit → refresh (content persists).
2. **Share** → add **Bob**. (The Share button appears only for the owner.)
3. **Switch user** → **Bob** → the document appears under *Shared with me*, badged "Shared by Alice Nguyen" → open it → edit it. Note Bob has no Share button.
4. Back on the dashboard, **Import a file** → pick any `.md` or `.txt` → it becomes a new editable document owned by you.

---

## Running locally

Requires Node 20+ (developed on 24) and any Postgres database.

```bash
npm install
cp .env.example .env.local     # then set DATABASE_URL
npm run db:push                # create the schema
npm run db:seed                # create the three accounts and four documents
npm run dev                    # http://localhost:3000
```

`DATABASE_URL` is the only environment variable. Any Postgres connection string works — the project uses [Neon](https://neon.tech) because it is free, serverless, and provisions in one command against a Vercel project:

```bash
vercel integration add neon    # provisions and injects DATABASE_URL
vercel env pull .env.local     # pull it locally
```

Other scripts:

```bash
npm test          # Vitest — the authorization matrix and the import pipeline
npm run typecheck # tsc --noEmit
npm run build     # production build
npm run db:studio # browse the data
```

> `drizzle-kit` and `tsx` do not read `.env.local` on their own, which is why the `db:*` scripts route through `dotenv-cli`.

---

## What it does

**Documents** — create, rename, edit, delete. Rich text via [Tiptap](https://tiptap.dev) (ProseMirror): bold, italic, underline, H1/H2/H3, bulleted and numbered lists. Content is stored as ProseMirror JSON, so structure round-trips exactly rather than being flattened into HTML or plain text.

**Autosave** — 500 ms after you stop typing, and at least every 5 seconds while you keep going. A status badge reports *Saving…* / *Saved* / a failure. There is no save button.

**Import** — **`.txt` and `.md`, up to 2 MB.** An imported file becomes a new editable document owned by you. Markdown structure is preserved: headings, emphasis, and lists all survive into the editor. The limits are stated next to the upload control in the UI as well as here.

**Sharing** — each document has one owner. The owner can grant any other seeded user access from a picker in the document header. A share grants **edit** access, including rename. Sharing, unsharing, and deleting stay with the owner. The dashboard splits documents into *My documents* and *Shared with me*, with the owner named on shared cards.

**Persistence** — Postgres. Documents, formatting, and shares all survive refresh, redeploy, and switching accounts.

---

## Architecture

```
Next.js 16 App Router  ·  React 19  ·  TypeScript  ·  Tailwind v4
Tiptap 3 (ProseMirror JSON)  ·  Drizzle ORM  ·  Neon Postgres  ·  Vitest
```

### Server Actions, no API layer

Every mutation is a Server Action; every read happens in a Server Component querying Drizzle directly. There are **no route handlers** — nothing in this app is called by anything other than this app's own UI, so an HTTP API would be a second surface to validate, authorize, and keep in sync for no benefit. One consequence worth naming: there is exactly one place identity is established and one place authorization is decided.

### Authorization is one function

`src/lib/access.ts` is the choke point. Every read or write that addresses a document *by id* goes through `requireDocumentAccess(docId, action)`.

```ts
resolveAccess(doc, sharedUserIds, userId): 'owner' | 'editor' | null
can(level, action): boolean          // owner ⇒ all; editor ⇒ read, edit
requireDocumentAccess(docId, action): Promise<DocAccess | null>
```

The decision itself is a **pure function** over plain data; the async wrapper does nothing but fetch the row and delegate. That split is deliberate — it is what makes the security-critical logic exhaustively testable without a database, and it keeps the I/O shell small enough to verify by reading.

The invariant for the app as a whole:

> Reads are either choke-pointed by document id, or scoped to the session user in SQL. There is no third option.

`requireDocumentAccess` returns `null` for **every** failure — no session, malformed id, no such document, no access, insufficient level. Callers map that to `notFound()` or to a single generic error string. "Doesn't exist" and "not yours" are indistinguishable from the outside, so the app cannot be used to probe which document ids are real.

Specific things this design forecloses, each of which is a real bug in this class of app:

- **Share-action IDOR.** `shareDocument` and `unshareDocument` both authorize with the `'share'` action, which `can()` grants to owners only. A version of `unshareDocument` that checked `'edit'` instead — the natural reflex, since it mutates a document the editor may edit — would let any collaborator revoke every *other* collaborator on a document they don't own.
- **Existence oracle via error messages.** Share failures all return one identical string. Distinguishing "no such user" from "no such document" would let a non-owner binary-search real document ids.
- **Client-supplied identity.** No action accepts "who am I" as an argument; identity is re-derived from the cookie on every call.
- **Client-side filtering.** The dashboard's two queries are scoped by `user_id` in SQL. Nothing fetches broadly and filters in React.

### Concurrency: optimistic, single-statement

Every save is a compare-and-swap:

```sql
UPDATE documents SET content = …, version = version + 1, updated_at = now()
WHERE id = $1 AND version = $2 RETURNING version
```

Zero rows returned, while the access check passed, means someone else saved first. The client is told so and offered a reload rather than being allowed to silently overwrite.

This is atomic without a transaction, which matters because the Neon HTTP driver has none: under `READ COMMITTED` the second concurrent `UPDATE` blocks on the row lock, then re-evaluates its `WHERE` against the committed row and matches nothing. Every write in this app is deliberately a single statement for that reason.

The client holds the version in a ref that it updates from every successful response. That sounds like a detail; it isn't. If the version were held as a prop, the second save of every session would send a stale value, match zero rows, and report a conflict — with one tab open and no collaborators. The document would accept exactly one save and then stop.

### Content validation is a round-trip, not a schema

Stored content is validated by parsing it through the real ProseMirror schema before any write:

```ts
try { PMNode.fromJSON(getSchema(extensions), content) } catch { reject }
```

The intuitive assumption — that Tiptap ignores content it doesn't understand — is wrong, and the failure mode is severe. `Schema.nodeFromJSON` *throws* on an unknown node type; Tiptap catches it, logs a console warning, and hands back an **empty document**. So a single bad write blanks the document on open, and the next keystroke autosaves that blank over the real content. No history, no recovery. Six lines at the write boundary close the whole class, and the same shared `extensions` array is used by the editor, the importer, and the seed, so the three can never drift apart.

Modelling the full ProseMirror schema in zod would have been hours of work for strictly less safety.

### Import pipeline

`.md` → `marked` → HTML → `generateJSON(html, extensions)` → ProseMirror JSON. `.txt` skips the HTML step entirely, since plain text has no markup to interpret and treating it as markup would surprise the user.

Routing markdown through the shared extension list sanitizes it as a side effect: unknown tags have no schema match, undeclared attributes are dropped, and a `javascript:` link is rejected by the link extension's own parse guard. The intermediate HTML is never stored and never rendered.

Parsing completes fully before anything is inserted, so a malformed file cannot leave a half-created document behind. Uploads are validated by **extension, not MIME type** — browsers report `.md` as `text/markdown`, `text/plain`, or `application/octet-stream` depending on the platform. That's safe here precisely because nothing uploaded is ever stored or served: the bytes are parsed into JSON and discarded, so a renamed `.exe` is just a parse failure.

### Data model

```
users            id (slug PK) · name · email
documents        id (uuid) · owner_id → users · title · content (jsonb) · version · timestamps
document_shares  (document_id, user_id) composite PK, both cascading
```

Ownership is a foreign key; shared access is a row. A share carries no role column — one implicit level, documented above.

The dashboard runs **two queries rather than one OR-join**: no row duplication, and the owned-versus-shared distinction the product needs falls straight out of the query structure instead of a per-row flag. Both indexes earn their place — the shares primary key `(document_id, user_id)` serves the by-document lookup in the choke point, and it *cannot* serve `WHERE user_id = ?`, which is why "shared with me" has its own index on `user_id`.

---

## Testing

```bash
npm test
```

Two suites, both pure, no database and no mocks:

**`src/lib/access.test.ts`** — the meaningful test. A full permission matrix over `resolveAccess`, `can`, and `validateShareTarget`, including the explicitly negative cases: an editor is denied `share` and `delete`. Those two assertions are the ones standing between the app and a collaborator who can revoke other collaborators or delete someone else's document.

**`src/lib/import.test.ts`** — the import pipeline: blank-line paragraph splitting, markdown headings/emphasis/lists surviving into ProseMirror JSON (this is the evidence for "formatting is preserved"), `javascript:` links not surviving, upload validation, filename clamping, and content validation rejecting an unknown node type.

**Why no database in the tests, deliberately:** the choke point is designed so the security decision is a pure function and the async wrapper is a thin, readable I/O shell. Testing the pure part exhaustively buys nearly all of the confidence at a fraction of the setup. Integration tests against a real Postgres, and end-to-end tests through the browser, are the honest next step — see below.

---

## Scope: what was cut, and why

Each of these was excluded on purpose, to protect depth in editing, sharing, and persistence:

- **No real-time collaboration** — no CRDT, no operational transform, no live cursors. Concurrent edits are handled honestly with optimistic version checks: the stale writer is told, not silently overwritten. Live co-editing is a multi-day subsystem, not a timebox feature.
- **No real authentication** — a seeded-account picker over an unsigned cookie. Real identity belongs with a real provider; a hand-rolled password flow would have consumed the budget and demonstrated less.
- **No sharing roles** — a share grants edit. No viewer/commenter tiers. The permission model is built to take a `role` column without restructuring (`can()` is already the only place levels are interpreted), it just doesn't have one.
- **No version history, comments, or suggestion mode.**
- **No search, folders, or pagination** — flat lists, correct at demo scale.
- **No blob storage** — uploads are converted into document content, not retained as files.
- **`.docx` import** — the pipeline is one `mammoth` call away from supporting it, but `.txt`/`.md` already satisfy the requirement and `.docx` has a long tail of style-mapping edge cases.
- **One database for dev and production, schema via `drizzle-kit push`** rather than versioned migrations. Right-sized for a demo; the first thing to change for anything real.
- **Single light theme** — a half-finished dark mode reads worse than none.

## Status

**Working end to end:** account switching · document create / rename / edit / delete · all named formatting controls · autosave with save-state feedback · conflict detection across two tabs or two users · `.txt` and `.md` import · sharing and unsharing · the owned-versus-shared split · persistence across refresh and redeploy · validation and error handling on every action · the automated test suites.

**Incomplete or deliberately absent:** everything in the cut list above.

**What I'd build next, with another 2–4 hours,** in priority order:

1. **Poll-when-clean refresh** (~30 min) — a read-only action returning the current version, polled every few seconds *only while the tab is visible and the local document has no unsaved changes*. The "only when clean" guard is what makes silent replacement safe. An idle tab would then converge on a collaborator's edits within seconds, making the app feel live without any of the machinery of real-time collaboration, and demoting the conflict banner to the case where it is genuinely the right answer.
2. **Role-based sharing** (~40 min) — a `role` column on `document_shares`, a select in the share picker, one line in `can()`, and a read-only editor mode. The permission matrix test grows by two rows.
3. **Integration tests against a real Postgres** (~45 min) — the pure-function tests cover the decision; these would cover the wiring, particularly that every action actually routes through the choke point.
4. **Export to Markdown** (~25 min) — `generateHTML` over the same shared extension array plus a Markdown serializer. Closes the loop the importer opens: import `.md`, edit with formatting, export `.md`.
5. **`.docx` import** (~20 min) — `mammoth` into the existing HTML→JSON path. Worth noting up front that mammoth inlines images as data URIs, which this schema drops.

---

## Notes on the security model

Worth stating plainly, since several of these are choices rather than oversights:

- The session cookie is **unsigned** and holds a plain user id. Anyone can edit it and become another seeded user. That is what "simulated authentication" means here, and it is why the accounts are public demo data. The cookie does carry `httpOnly`, `sameSite=lax`, `secure` in production, and an explicit expiry.
- **CSRF** is not an exposure despite cookie-only identity: Next compares `Origin` against `Host` for Server Action requests, and invoking one requires a header a cross-site form post cannot set. `sameSite=lax` is belt-and-braces. Login CSRF is meaningless when all three accounts are public anyway.
- **Access revocation is not live.** Unsharing takes effect on the next load or the next save — the revoked user's open tab keeps its rendered content until then, and its next save is rejected with a terminal message rather than an endless retry.
- **Shared collaborators can rename** a document, deliberately: a share grants edit, and the title is part of the document.
- Document ids are uuids and are not guessable, but nothing depends on that — the choke point is the control.
