"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { documentShares, users } from "@/db/schema";
import { requireDocumentAccess, validateShareTarget } from "@/lib/access";
import { docIdSchema, userIdSchema, type ActionResult } from "@/lib/validation";

/**
 * Share and unshare are the two places where a mistake in *ordering* is worth
 * more to an attacker than a mistake in logic, so both functions follow the
 * same three steps in the same order:
 *
 *   1. Shape validation only — zod, no I/O.
 *   2. `requireDocumentAccess(docId, "share")` — the authorization choke point.
 *   3. Everything else, including any lookup of the target user.
 *
 * Step 3 must not move ahead of step 2. Looking up the share target first and
 * reporting "No such user" would turn this action into an existence oracle for
 * document ids: a caller who guesses an id and gets "No such user" has learned
 * the document is real, while "Document not found." tells them it is not.
 * That is why every failure below — malformed id, unknown document, not the
 * owner, unknown target user — returns the byte-identical string.
 *
 * `unshare` uses the "share" verb too, not "edit". `can()` grants "share" to
 * owners only; if unshare asked for "edit", any collaborator could revoke every
 * other collaborator on a document they do not own.
 */
export async function shareDocument(
  docId: string,
  targetUserId: string,
): Promise<ActionResult> {
  const id = docIdSchema.safeParse(docId);
  const target = userIdSchema.safeParse(targetUserId);
  if (!id.success || !target.success) {
    return { ok: false, error: "Document not found." };
  }

  const access = await requireDocumentAccess(id.data, "share");
  if (!access) return { ok: false, error: "Document not found." };

  // Authorized as owner from here on, so a DB lookup keyed on caller-supplied
  // input can no longer leak anything the caller doesn't already have.
  const [existing] = await getDb()
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, target.data))
    .limit(1);
  if (!existing) return { ok: false, error: "Document not found." };

  const check = validateShareTarget(
    access.level,
    access.user.id,
    target.data,
    access.shares,
  );
  if (check === "denied") return { ok: false, error: "Document not found." };
  // Self-shares are UI-unreachable (the picker excludes the caller), so this
  // only fires for hand-crafted requests — keep the uniform failure string.
  if (check === "self") return { ok: false, error: "Document not found." };
  // Already a collaborator — succeed silently rather than surfacing an error
  // for a state the caller was asking for anyway.
  if (check === "noop") return { ok: true, data: undefined };

  await getDb()
    .insert(documentShares)
    .values({ documentId: access.doc.id, userId: target.data })
    // A double-click races two identical inserts; the second must not 500.
    .onConflictDoNothing();

  revalidatePath("/docs");
  revalidatePath(`/docs/${access.doc.id}`);
  return { ok: true, data: undefined };
}

export async function unshareDocument(
  docId: string,
  targetUserId: string,
): Promise<ActionResult> {
  const id = docIdSchema.safeParse(docId);
  const target = userIdSchema.safeParse(targetUserId);
  if (!id.success || !target.success) {
    return { ok: false, error: "Document not found." };
  }

  const access = await requireDocumentAccess(id.data, "share");
  if (!access) return { ok: false, error: "Document not found." };

  // No users-table lookup here: `access.shares` is the authoritative list for
  // this document and was already fetched by the choke point. A target who is
  // not on it is a no-op, which is also what a repeated click looks like.
  if (!access.shares.includes(target.data)) {
    return { ok: true, data: undefined };
  }

  await getDb()
    .delete(documentShares)
    .where(
      and(
        eq(documentShares.documentId, access.doc.id),
        eq(documentShares.userId, target.data),
      ),
    );

  revalidatePath("/docs");
  revalidatePath(`/docs/${access.doc.id}`);
  return { ok: true, data: undefined };
}
