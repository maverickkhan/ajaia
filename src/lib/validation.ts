import { z } from "zod";
import { getSchema } from "@tiptap/core";
import { Node as PMNode } from "@tiptap/pm/model";
import { extensions } from "./editor";
import type { DocJSON } from "@/db/schema";

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_CONTENT_BYTES = 512 * 1024; // 512 KB of serialized JSON

/**
 * Extension whitelist rather than MIME sniffing: browsers report .md as
 * text/markdown, text/plain or application/octet-stream depending on the OS.
 * This is safe because nothing uploaded is ever stored or served — the bytes
 * are parsed into ProseMirror JSON and discarded, so a renamed .exe is just a
 * parse failure.
 */
export const ALLOWED_EXTENSIONS = ["txt", "md"] as const;
export const ALLOWED_EXTENSIONS_LABEL = ".txt, .md";
export const UPLOAD_HINT = `${ALLOWED_EXTENSIONS_LABEL} — max 2 MB`;
export const ACCEPT_ATTR = ".txt,.md,text/plain,text/markdown";

export const titleSchema = z.string().trim().min(1).max(200);

/**
 * Deliberately z.guid() and not z.uuid(). This guard exists to stop a
 * malformed string from reaching Postgres, where it would raise a 22P02 and
 * surface as a 500 that leaks information through its error shape — so the
 * question it must answer is "will Postgres accept this as a uuid?", which
 * means any 8-4-4-4-12 hex string.
 *
 * z.uuid() additionally enforces the RFC 4122 version and variant bits, which
 * is a stricter question than the database asks, and it rejects the readable
 * fixed ids the seed uses (…-0001 has a zero version nibble). Using it here
 * made every seeded document 404 for its own owner.
 */
export const docIdSchema = z.guid();
export const userIdSchema = z.string().trim().min(1).max(64);

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: "conflict" | "gone" };

/** The ProseMirror schema built from the shared extension list, once. */
const pmSchema = getSchema(extensions);

/**
 * Validating stored content matters more than it looks. ProseMirror's
 * Schema.nodeFromJSON *throws* on an unknown node type; Tiptap catches that,
 * logs a warning and hands back an EMPTY document. So unchecked content is not
 * a rendering problem, it is silent data loss: one bad write blanks the
 * document, and the next keystroke persists the blank over the real content.
 *
 * Round-tripping through the real schema here rejects that write at the door.
 * Returns the original object rather than a parsed copy so no attributes are
 * stripped along the way.
 */
export function validateContent(
  content: unknown,
): ActionResult<DocJSON> {
  if (
    typeof content !== "object" ||
    content === null ||
    (content as { type?: unknown }).type !== "doc"
  ) {
    return { ok: false, error: "Invalid document content." };
  }
  const size = JSON.stringify(content).length;
  if (size > MAX_CONTENT_BYTES) {
    return {
      ok: false,
      error: "This document is too large to save (limit 512 KB of text).",
    };
  }
  try {
    PMNode.fromJSON(pmSchema, content);
  } catch {
    return { ok: false, error: "Invalid document content." };
  }
  return { ok: true, data: content as DocJSON };
}

export function fileExtension(filename: string): string {
  const base = filename.slice(filename.lastIndexOf("/") + 1);
  const dot = base.lastIndexOf(".");
  if (dot <= 0) return "";
  return base.slice(dot + 1).toLowerCase();
}

export function validateUpload(file: {
  name: string;
  size: number;
}): ActionResult<{ ext: string }> {
  if (file.size === 0) {
    return { ok: false, error: "That file is empty." };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: "File too large (max 2 MB)." };
  }
  const ext = fileExtension(file.name);
  if (!(ALLOWED_EXTENSIONS as readonly string[]).includes(ext)) {
    return {
      ok: false,
      error: `Unsupported file type — upload ${ALLOWED_EXTENSIONS_LABEL}.`,
    };
  }
  return { ok: true, data: { ext } };
}

/** Filenames are user input too: clamp before they become a title column. */
export function titleFromFilename(filename: string): string {
  const base = filename.slice(filename.lastIndexOf("/") + 1);
  const dot = base.lastIndexOf(".");
  const stem = dot > 0 ? base.slice(0, dot) : base;
  return stem.trim().slice(0, 200) || "Untitled document";
}
