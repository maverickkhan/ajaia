import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { documents, documentShares, type Document, type User } from "@/db/schema";
import { getSessionUser } from "./auth";
import { docIdSchema } from "./validation";

export type AccessLevel = "owner" | "editor";
export type DocAction = "read" | "edit" | "share" | "delete";

/**
 * Pure access decision. Unit-tested exhaustively in access.test.ts — this is
 * where the security-relevant logic lives, so it deliberately takes plain data
 * and touches no I/O.
 */
export function resolveAccess(
  doc: { ownerId: string },
  sharedUserIds: string[],
  userId: string,
): AccessLevel | null {
  if (doc.ownerId === userId) return "owner";
  if (sharedUserIds.includes(userId)) return "editor";
  return null;
}

/**
 * A share grants edit access (content and title). Sharing, unsharing and
 * deleting stay with the owner — an editor who could unshare could revoke
 * every other collaborator on a document they do not own.
 */
export function can(level: AccessLevel, action: DocAction): boolean {
  if (level === "owner") return true;
  return action === "read" || action === "edit";
}

export type ShareCheck = "ok" | "noop" | "self" | "denied";

/** Pure share-target rules, kept out of the action so they can be tested. */
export function validateShareTarget(
  level: AccessLevel,
  callerId: string,
  targetId: string,
  existingShares: string[],
): ShareCheck {
  if (!can(level, "share")) return "denied";
  if (targetId === callerId) return "self";
  if (existingShares.includes(targetId)) return "noop";
  return "ok";
}

export type DocAccess = {
  doc: Document;
  shares: string[];
  level: AccessLevel;
  user: User;
};

/**
 * The choke point. Every read or write that addresses a document *by id* goes
 * through here first.
 *
 * The invariant for the app as a whole: reads are either choke-pointed by
 * document id, or scoped to the session user in SQL. There is no third option.
 *
 * Returns null for every failure mode — no session, malformed id, no such
 * document, no access, insufficient level — so that "doesn't exist" and "not
 * yours" are indistinguishable to a caller probing for document ids.
 */
export async function requireDocumentAccess(
  docId: string,
  action: DocAction,
): Promise<DocAccess | null> {
  const user = await getSessionUser();
  if (!user) return null;
  // Guard before Postgres sees it: a malformed uuid would raise 22P02, which
  // surfaces as a 500 and leaks information through the error shape.
  if (!docIdSchema.safeParse(docId).success) return null;

  const rows = await getDb()
    .select({ doc: documents, shareUserId: documentShares.userId })
    .from(documents)
    .leftJoin(documentShares, eq(documentShares.documentId, documents.id))
    .where(eq(documents.id, docId));

  if (rows.length === 0) return null;
  const doc = rows[0].doc;
  const shares = rows
    .map((r) => r.shareUserId)
    .filter((v): v is string => v !== null);

  const level = resolveAccess(doc, shares, user.id);
  if (!level || !can(level, action)) return null;
  return { doc, shares, level, user };
}
