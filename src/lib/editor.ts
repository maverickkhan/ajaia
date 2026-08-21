import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import type { JSONContent } from "@tiptap/core";
import type { DocJSON } from "@/db/schema";

/**
 * The single source of truth for the editor schema. The client editor and the
 * server-side import pipeline both build from this array, so content produced
 * by an import can never contain a node the editor cannot render.
 *
 * StarterKit v3 already bundles Bold, Italic, Underline, Link, Heading,
 * BulletList and OrderedList — do not install those extensions separately.
 */
export const extensions = [
  StarterKit.configure({
    // Link's click handler calls window.open(href) with no validation of its
    // own. An editor has no business navigating on click, so close that path.
    link: { openOnClick: false },
  }),
  Placeholder.configure({ placeholder: "Start writing…" }),
];

export const EMPTY_DOC: DocJSON = {
  type: "doc",
  content: [{ type: "paragraph" }],
};

export type { JSONContent };

/**
 * Deep-clone a ProseMirror document into plain JSON before it crosses a Server
 * Action boundary.
 *
 * `editor.getJSON()` hands back ProseMirror's own node attribute objects, which
 * are created with `Object.create(null)`. React's Server Action serializer only
 * accepts plain objects, so it replaces each null-prototype `attrs` with a
 * temporary client reference — and the server then fails on the first property
 * read with "Cannot access level on the server". The document arrives with the
 * `attrs` stripped from every heading, fails schema validation, and the save is
 * rejected. Silently, on every keystroke.
 *
 * A JSON round-trip normalizes the prototypes and costs nothing at this size.
 */
export function toPlainDoc(doc: DocJSON): DocJSON {
  return JSON.parse(JSON.stringify(doc)) as DocJSON;
}
