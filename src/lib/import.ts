import { generateJSON } from "@tiptap/html/server";
import { marked } from "marked";
import { extensions, EMPTY_DOC } from "./editor";
import { MAX_CONTENT_BYTES } from "./validation";
import type { ActionResult } from "./validation";
import type { DocJSON } from "@/db/schema";

/**
 * Plain text: one paragraph per blank-line-separated block. No HTML step —
 * .txt has no markup to interpret, and treating it as markup would be a
 * surprise for the user.
 */
export function textToDoc(text: string): DocJSON {
  const blocks = text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  if (blocks.length === 0) return EMPTY_DOC;
  return {
    type: "doc",
    content: blocks.map((block) => ({
      type: "paragraph",
      content: [{ type: "text", text: block }],
    })),
  };
}

/**
 * Markdown goes through HTML and then straight into the *shared* extension
 * list, so the result is by construction renderable by the editor. It also
 * sanitizes for free: unknown tags have no schema match and undeclared
 * attributes are dropped, and a `[x](javascript:...)` link is rejected by
 * Link's own parse guard.
 *
 * marked.parse is typed `string | Promise<string>`; the { async: false }
 * overload is the one that returns a plain string.
 */
export function markdownToDoc(md: string): DocJSON {
  const html = marked.parse(md, { async: false });
  const json = generateJSON(html, extensions) as DocJSON;
  if (!json.content || json.content.length === 0) return EMPTY_DOC;
  return json;
}

export function parseByExtension(ext: string, text: string): DocJSON {
  if (ext === "md") return markdownToDoc(text);
  return textToDoc(text);
}

/**
 * The full import. Parses to the end *before* anything is written, so a
 * failed import can never leave a half-created document behind.
 *
 * The converted-size check is not redundant with the 2 MB upload cap: a large
 * markdown file expands well past the 512 KB content limit, which would
 * produce a document that saves once and then rejects every autosave forever.
 */
export function fileTextToDoc(ext: string, text: string): ActionResult<DocJSON> {
  let doc: DocJSON;
  try {
    doc = parseByExtension(ext, text);
  } catch {
    return { ok: false, error: "Couldn't read that file — it may be corrupted." };
  }
  if (JSON.stringify(doc).length > MAX_CONTENT_BYTES) {
    return { ok: false, error: "That file is too large once converted (limit 512 KB of text)." };
  }
  return { ok: true, data: doc };
}
