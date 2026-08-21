/**
 * Seeds the three demo accounts and four documents that the app assumes exist.
 *
 * Run with `npm run db:seed` (dotenv loads .env.local, tsx runs this file).
 * Imports are relative rather than "@/..." because tsx resolves against
 * tsconfig paths only under a bundler — plain node resolution is what runs here.
 *
 * Idempotency is the whole design constraint. documents.id defaults to
 * gen_random_uuid() and nothing else about a document is unique, so an insert
 * without an explicit id has no conflict target: re-running would stack up a
 * second copy of every document plus a second set of shares behind it. Fixed
 * uuids give onConflictDoNothing() a primary key to collide with, which makes
 * this script safe to run as many times as you like.
 */
import { getDb } from "../src/db/index";
import { documents, documentShares, users } from "../src/db/schema";
import { markdownToDoc } from "../src/lib/import";

const USERS = [
  { id: "alice", name: "Alice Nguyen", email: "alice@example.com" },
  { id: "bob", name: "Bob Osei", email: "bob@example.com" },
  { id: "carol", name: "Carol Diaz", email: "carol@example.com" },
];

const DOC_IDS = {
  welcome: "00000000-0000-0000-0000-000000000001",
  roadmap: "00000000-0000-0000-0000-000000000002",
  notes: "00000000-0000-0000-0000-000000000003",
  onboarding: "00000000-0000-0000-0000-000000000004",
} as const;

/**
 * Bodies are authored as markdown and pushed through the real import pipeline
 * rather than hand-written as ProseMirror JSON. Two reasons: a typo'd node type
 * in hand-written JSON renders as a blank document with no error anywhere, and
 * running the seed through markdownToDoc smoke-tests the import path on every
 * run — if the extension list and the parser ever drift apart, seeding breaks
 * loudly instead of the first user upload breaking quietly.
 */
const WELCOME_MD = `
# Welcome to Ajaia Docs

Ajaia is a small collaborative document editor. Type anywhere in this document
and your changes are saved a moment after you stop — there is no save button to
hunt for. Watch the status line beside the title to see when a save lands.

## What you can do here

- Format text as **bold** or *italic*, and structure it with headings.
- Build bulleted and numbered lists from the toolbar or with markdown shortcuts.
- Rename a document by editing its title at the top of the page.
- Import a .txt or .md file from the documents list — this page was written as
  markdown and converted on the way in, which is why it already has structure.

## Sign-in is simulated

There are no passwords here. The sign-in screen lists the seeded accounts and
picking one sets a cookie that identifies you for the rest of the session. That
is deliberate: this project is about editing and sharing documents, so
authentication is stubbed rather than half-built. Everything downstream of it —
who owns a document, who may edit it, who may share it — is enforced for real
on the server.

## Try sharing in three steps

1. Open **Share** while viewing a document you own, and pick a teammate.
2. Sign out, then sign back in as that teammate. The document now appears under
   *Shared with me* on their documents list.
3. Open it in two browser windows as two different people and type in both. The
   second window to save is told the document changed underneath it rather than
   being allowed to overwrite the first — reload to pick up the other's work.

## Who can do what

The owner of a document can edit it, share it, unshare it and delete it. Someone
the document was *shared with* can read and edit it — including the title — but
cannot change who else has access or delete work that is not theirs. Alice,
Bob and Carol have each shared something with the others, so every account has
both kinds of document waiting on its list.
`;

const ROADMAP_MD = `
# Q3 Roadmap Draft

Working draft, not circulated yet. The goal for the quarter is to stop losing
work in the editor and to make collaboration something people reach for rather
than something they work around.

## Themes

**Durability first.** Every save is a compare-and-swap against a version
counter, so two people editing the same paragraph produce a visible conflict
instead of one silently overwriting the other. The remaining gap is recovery:
when a conflict does happen we ask the author to choose, and that choice
deserves a better explanation than it currently gets.

**Import without surprises.** Plain text and markdown land cleanly today.
Anything richer needs a conversion story we can actually defend, and a size
budget that fails at upload time rather than three keystrokes into the first
autosave.

## Candidate work

1. Conflict resolution UI with a side-by-side preview of both versions.
2. Presence indicators so you can see who else has the document open.
3. Document search across owned and shared documents.
4. An audit trail of share and unshare events, visible to the owner.

## Explicitly out of scope

- Real-time character-level merging. That is CRDT territory and a quarter of
  its own.
- Comments and suggestions. Worth doing, but not before conflicts feel safe.
- Permission tiers beyond owner and editor. A read-only tier keeps coming up;
  revisit it once sharing sees real use.
`;

const NOTES_MD = `
# Meeting Notes — Platform Sync

*Attendees: Bob Osei, Alice Nguyen, Carol Diaz. Notes by Bob.*

## Editor reliability

Alice walked through the autosave path. Saves are debounced, and each one sends
the version the client last saw; the server increments only if that version
still matches. A stale save comes back as a conflict rather than an overwrite,
which is the behaviour we wanted, but the recovery flow is still a blunt choice
between keeping your copy and reloading theirs.

**Action:** Alice to sketch the conflict dialog before the next sync.

## Sharing model

We kept the model deliberately small: an owner and a set of editors. Editors can
change content and titles, owners keep exclusive control of sharing and
deletion. Carol pushed for a read-only tier for reviewers who should not touch
the text. Agreed it is a real need, agreed it is not this quarter's work.

**Action:** Carol to write up the reviewer use case with two concrete examples.

## Import

Uploads are limited to plain text and markdown, capped at two megabytes, and
converted server-side into the same schema the editor uses. Nothing uploaded is
stored or served back, so the attack surface is a parse failure rather than a
hosted file.

## Next steps

1. Conflict dialog sketch — Alice, before next sync.
2. Reviewer tier write-up — Carol, end of week.
3. Import limits documented in the help page — Bob, no date yet.
`;

const ONBOARDING_MD = `
# Onboarding Checklist

Everything a new teammate needs in their first week, in the order it tends to
matter. Tick items off in place — you have edit access to this document.

## Day one

1. Sign in and confirm you can see both your own documents and the ones shared
   with you.
2. Create a scratch document and try the toolbar: headings, **bold**, *italic*,
   bulleted and numbered lists.
3. Import a markdown file to see how formatting survives the conversion.

## First week

- Read the Q3 roadmap draft and bring one question to the next platform sync.
- Pair with someone on a real document so you see a conflict happen at least
  once while a colleague is next to you.
- Share a document with your onboarding buddy, then have them share one back.

## Things that surprise people

**Autosave has no button.** Changes save on their own shortly after you stop
typing, and the status beside the title tells you where a save got to.

**Sharing is not symmetric.** Being shared a document lets you edit it, not
give it away. Only the owner can add or remove collaborators, or delete it.

**Sign-in is simulated.** Pick an account from the list; there is no password.
It is a demo of the document model, not of the login screen.
`;

const now = Date.now();
const minutesAgo = (minutes: number) => new Date(now - minutes * 60_000);

const DOCS = [
  {
    id: DOC_IDS.welcome,
    ownerId: "alice",
    title: "Welcome to Ajaia Docs",
    content: markdownToDoc(WELCOME_MD),
    createdAt: minutesAgo(2880),
    updatedAt: minutesAgo(12),
  },
  {
    id: DOC_IDS.roadmap,
    ownerId: "alice",
    title: "Q3 Roadmap Draft",
    content: markdownToDoc(ROADMAP_MD),
    createdAt: minutesAgo(1440),
    updatedAt: minutesAgo(95),
  },
  {
    id: DOC_IDS.notes,
    ownerId: "bob",
    title: "Meeting Notes — Platform Sync",
    content: markdownToDoc(NOTES_MD),
    createdAt: minutesAgo(600),
    updatedAt: minutesAgo(240),
  },
  {
    id: DOC_IDS.onboarding,
    ownerId: "carol",
    title: "Onboarding Checklist",
    content: markdownToDoc(ONBOARDING_MD),
    createdAt: minutesAgo(4320),
    updatedAt: minutesAgo(430),
  },
];

/**
 * Shared both directions on purpose: whichever account you sign in as, the
 * documents list has something under "Yours" and something under "Shared with
 * me". An empty half of that screen reads as a broken app.
 */
const SHARES = [
  { documentId: DOC_IDS.welcome, userId: "bob" },
  { documentId: DOC_IDS.welcome, userId: "carol" },
  { documentId: DOC_IDS.notes, userId: "alice" },
  { documentId: DOC_IDS.onboarding, userId: "alice" },
];

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error(
      [
        "DATABASE_URL is not set.",
        "",
        "Create .env.local in the project root with your Neon connection string:",
        '  DATABASE_URL="postgresql://user:password@host/db?sslmode=require"',
        "",
        "Then push the schema and seed:",
        "  npm run db:push",
        "  npm run db:seed",
      ].join("\n"),
    );
    process.exit(1);
  }

  const db = getDb();

  // FK order matters and there is no transaction to fall back on: neon-http
  // issues each statement as its own HTTP request, so documents must not be
  // able to reference a user that is not committed yet.
  await db.insert(users).values(USERS).onConflictDoNothing();
  await db.insert(documents).values(DOCS).onConflictDoNothing();
  await db.insert(documentShares).values(SHARES).onConflictDoNothing();

  const sharesByDoc = new Map<string, string[]>();
  for (const share of SHARES) {
    const list = sharesByDoc.get(share.documentId) ?? [];
    list.push(share.userId);
    sharesByDoc.set(share.documentId, list);
  }

  console.log(
    `\nSeeded ${USERS.length} users, ${DOCS.length} documents, ${SHARES.length} shares.\n`,
  );
  console.log("Users (sign in as any of these — no password):");
  for (const user of USERS) {
    console.log(`  ${user.id.padEnd(6)} ${user.name} <${user.email}>`);
  }
  console.log("\nDocuments:");
  for (const doc of DOCS) {
    const shared = sharesByDoc.get(doc.id);
    const audience = shared ? `shared with ${shared.join(", ")}` : "private";
    console.log(`  ${doc.id}  ${doc.title}`);
    console.log(`  ${" ".repeat(36)}  owner ${doc.ownerId} — ${audience}`);
  }
  console.log("\nRe-running this script is safe: every insert is keyed and idempotent.\n");
  process.exit(0);
}

main().catch((error) => {
  console.error("\nSeed failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
