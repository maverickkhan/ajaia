"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { documents, type DocJSON } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { requireDocumentAccess } from "@/lib/access";
import { EMPTY_DOC } from "@/lib/editor";
import {
  docIdSchema,
  titleSchema,
  validateContent,
  type ActionResult,
} from "@/lib/validation";

/**
 * One message for every way a document can be unavailable — missing, deleted,
 * never shared, share just revoked. Distinguishing them would turn this action
 * into an existence oracle for document ids.
 */
const NOT_FOUND = "Document not found.";

const versionSchema = z.number().int().nonnegative();

/**
 * Creates an empty document owned by the session user and sends them into it.
 *
 * `title` is left off the insert on purpose so the column default applies —
 * one definition of "Untitled document", in the schema.
 */
export async function createDocument(): Promise<void> {
  const user = await requireUser();

  const [row] = await getDb()
    .insert(documents)
    .values({ ownerId: user.id, content: EMPTY_DOC })
    .returning({ id: documents.id });

  revalidatePath("/docs");
  // Deliberately outside any try: redirect() signals by throwing NEXT_REDIRECT,
  // and a catch around it would swallow the navigation.
  redirect(`/docs/${row.id}`);
}

/**
 * The optimistic-concurrency compare-and-swap. `version` is the version the
 * client last saw; the write lands only if the row still carries it.
 */
export async function saveDocument(input: {
  docId: string;
  version: number;
  content?: DocJSON;
  title?: string;
}): Promise<ActionResult<{ version: number }>> {
  // Shape first, authorization second, everything else after that. Validating
  // here keeps malformed input from ever reaching Postgres, and keeps the
  // authorization check ahead of every other lookup.
  const { docId, version, content, title } = input ?? {};

  if (!docIdSchema.safeParse(docId).success) {
    return { ok: false, error: NOT_FOUND, code: "gone" };
  }
  if (!versionSchema.safeParse(version).success) {
    return { ok: false, error: "Invalid document version." };
  }
  if (content === undefined && title === undefined) {
    return { ok: false, error: "Nothing to save." };
  }

  let nextTitle: string | undefined;
  if (title !== undefined) {
    const parsed = titleSchema.safeParse(title);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Title must be between 1 and 200 characters.",
      };
    }
    nextTitle = parsed.data;
  }

  let nextContent: DocJSON | undefined;
  if (content !== undefined) {
    const parsed = validateContent(content);
    if (!parsed.ok) return parsed;
    nextContent = parsed.data;
  }

  const access = await requireDocumentAccess(docId, "edit");
  // `gone` is load-bearing for the client: it is the signal to stop autosaving
  // altogether rather than retry against a document whose access was revoked
  // mid-session. Without it the editor spins on "retrying" while implying the
  // work will eventually land.
  if (!access) return { ok: false, error: NOT_FOUND, code: "gone" };

  let rows: { version: number }[];
  try {
    // A single atomic statement, which is both required and sufficient here.
    // Required: neon-http speaks one HTTP request per query and has no
    // interactive transactions, so db.transaction() throws. Sufficient: under
    // READ COMMITTED a concurrent UPDATE of the same row blocks on the row
    // lock, then re-evaluates its WHERE against the newly committed row — the
    // version no longer matches, so it updates zero rows and reports the
    // conflict instead of clobbering the winner.
    rows = await getDb()
      .update(documents)
      .set({
        ...(nextContent ? { content: nextContent } : {}),
        ...(nextTitle ? { title: nextTitle } : {}),
        version: sql`${documents.version} + 1`,
        updatedAt: new Date(),
      })
      .where(and(eq(documents.id, docId), eq(documents.version, version)))
      .returning({ version: documents.version });
  } catch {
    // Infrastructure failure, not a conflict and not a permissions problem —
    // no code, so the client keeps retrying this one.
    return { ok: false, error: "Couldn't save. Retrying…" };
  }

  if (rows.length === 0) {
    // Access was fine a moment ago, so the row exists and is reachable: the
    // only way to match zero rows is a version mismatch.
    return {
      ok: false,
      error: "This document was changed by someone else.",
      code: "conflict",
    };
  }

  // No revalidatePath: this action fires on a timer underneath a live editor,
  // and revalidating would invalidate the client Router Cache and refresh the
  // tree out from under the user's cursor.
  return { ok: true, data: { version: rows[0].version } };
}

/**
 * The escape hatch from a conflict. `saveDocument` cannot hand back the
 * server's current version without muddying the failure channel, so the client
 * asks for it here and re-saves with it to force "keep mine" through.
 */
export async function getDocumentVersion(
  docId: string,
): Promise<ActionResult<{ version: number }>> {
  if (!docIdSchema.safeParse(docId).success) {
    return { ok: false, error: NOT_FOUND, code: "gone" };
  }

  // 'edit' rather than 'read': the only caller is about to write, and this
  // must not become a way for a read-only viewer to poll a document's state.
  const access = await requireDocumentAccess(docId, "edit");
  if (!access) return { ok: false, error: NOT_FOUND, code: "gone" };

  return { ok: true, data: { version: access.doc.version } };
}

/** Owner-only — `can()` denies 'delete' to editors. */
export async function deleteDocument(docId: string): Promise<ActionResult> {
  if (!docIdSchema.safeParse(docId).success) {
    return { ok: false, error: NOT_FOUND };
  }

  const access = await requireDocumentAccess(docId, "delete");
  if (!access) return { ok: false, error: NOT_FOUND };

  // Rows in document_shares go with it via ON DELETE CASCADE, which keeps this
  // a single statement — neon-http could not wrap two in a transaction anyway.
  await getDb().delete(documents).where(eq(documents.id, docId));

  revalidatePath("/docs");
  return { ok: true, data: undefined };
}
