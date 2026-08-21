import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { EMPTY_DOC } from "./editor";
import { markdownToDoc, textToDoc } from "./import";
import {
  MAX_UPLOAD_BYTES,
  docIdSchema,
  titleFromFilename,
  validateContent,
  validateUpload,
} from "./validation";

type Node = { type?: string; content?: unknown[]; marks?: unknown[]; attrs?: Record<string, unknown> };

/** Flattens a ProseMirror document into a list of nodes, depth first. */
function nodes(doc: unknown): Node[] {
  const out: Node[] = [];
  const walk = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (typeof value !== "object" || value === null) return;
    const node = value as Node;
    out.push(node);
    if (node.content) walk(node.content);
  };
  walk((doc as Node).content ?? []);
  return out;
}

function nodeTypes(doc: unknown): string[] {
  return nodes(doc).map((node) => node.type ?? "");
}

function markTypes(doc: unknown): string[] {
  return nodes(doc).flatMap((node) =>
    ((node.marks ?? []) as Node[]).map((mark) => mark.type ?? ""),
  );
}

function marksOfType(doc: unknown, type: string): Node[] {
  return nodes(doc).flatMap((node) =>
    ((node.marks ?? []) as Node[]).filter((mark) => mark.type === type),
  );
}

describe("textToDoc", () => {
  it("splits blank-line separated blocks into one paragraph each", () => {
    const doc = textToDoc("First block.\n\nSecond block.\n\n\nThird block.");
    expect(doc.content).toHaveLength(3);
    expect(nodeTypes(doc).filter((t) => t === "paragraph")).toHaveLength(3);
    expect(nodes(doc).map((n) => (n as { text?: string }).text).filter(Boolean)).toEqual([
      "First block.",
      "Second block.",
      "Third block.",
    ]);
  });

  it("keeps single newlines inside a block instead of fragmenting it", () => {
    const doc = textToDoc("line one\nline two");
    expect(doc.content).toHaveLength(1);
  });

  it("collapses CRLF so a Windows file does not gain stray carriage returns", () => {
    const crlf = textToDoc("First block.\r\n\r\nSecond block.");
    expect(crlf).toEqual(textToDoc("First block.\n\nSecond block."));
    expect(JSON.stringify(crlf)).not.toContain("\\r");
  });

  it("returns the empty document for an empty or whitespace-only file", () => {
    expect(textToDoc("")).toEqual(EMPTY_DOC);
    expect(textToDoc("   \n\n \t \n")).toEqual(EMPTY_DOC);
  });
});

describe("markdownToDoc", () => {
  // The evidence for "formatting is preserved on import": assert the actual
  // node and mark types the editor will be handed, not merely that parsing
  // completed. A pipeline that silently flattened everything to paragraphs
  // would pass a does-not-throw test.
  const MARKDOWN = [
    "# Project brief",
    "",
    "## Background",
    "",
    "The **headline** number moved, and the *reason* is not obvious.",
    "",
    "- first bullet",
    "- second bullet",
    "",
    "1. first step",
    "2. second step",
    "",
  ].join("\n");

  const doc = markdownToDoc(MARKDOWN);

  it("preserves heading levels rather than flattening every heading to one size", () => {
    const headings = nodes(doc).filter((n) => n.type === "heading");
    expect(headings.map((h) => h.attrs?.level)).toEqual([1, 2]);
  });

  it("preserves bold and italic as marks on the text", () => {
    expect(markTypes(doc)).toContain("bold");
    expect(markTypes(doc)).toContain("italic");
  });

  it("preserves bulleted and numbered lists as distinct list types", () => {
    const types = nodeTypes(doc);
    expect(types).toContain("bulletList");
    expect(types).toContain("orderedList");
    expect(types).toContain("listItem");
  });

  it("produces a document the editor schema can render", () => {
    // Round-tripping through validateContent proves every node markdown
    // produced is one the shared extension list actually declares.
    expect(validateContent(doc).ok).toBe(true);
  });

  it("returns the empty document for markdown with no content", () => {
    expect(markdownToDoc("")).toEqual(EMPTY_DOC);
    expect(markdownToDoc("   \n\n")).toEqual(EMPTY_DOC);
  });

  it("keeps an ordinary https link intact", () => {
    const linked = markdownToDoc("[docs](https://example.com/docs)");
    expect(marksOfType(linked, "link").map((m) => m.attrs?.href)).toEqual([
      "https://example.com/docs",
    ]);
  });

  it("does not let a javascript: link survive import as a live href", () => {
    // An imported file is untrusted input that later renders inside the
    // editor. A surviving javascript: href would be stored XSS reachable by
    // anyone the document is shared with.
    const hostile = markdownToDoc("[click me](javascript:alert(document.cookie))");
    const hrefs = marksOfType(hostile, "link").map((m) => String(m.attrs?.href ?? ""));
    expect(hrefs.some((href) => href.toLowerCase().startsWith("javascript:"))).toBe(false);
    expect(JSON.stringify(hostile).toLowerCase()).not.toContain("javascript:");
    // The text itself is kept — sanitizing drops the link, not the content.
    expect(JSON.stringify(hostile)).toContain("click me");
  });
});

describe("validateUpload", () => {
  it("rejects an executable however plausible the name looks", () => {
    const result = validateUpload({ name: "resume.exe", size: 1024 });
    expect(result.ok).toBe(false);
  });

  it("rejects a file with no extension at all", () => {
    expect(validateUpload({ name: "README", size: 512 }).ok).toBe(false);
  });

  it("rejects a zero-byte file", () => {
    expect(validateUpload({ name: "notes.txt", size: 0 }).ok).toBe(false);
  });

  it("rejects anything over the upload cap", () => {
    expect(validateUpload({ name: "notes.md", size: MAX_UPLOAD_BYTES + 1 }).ok).toBe(false);
    expect(validateUpload({ name: "notes.md", size: MAX_UPLOAD_BYTES }).ok).toBe(true);
  });

  it("accepts .txt and .md", () => {
    expect(validateUpload({ name: "notes.txt", size: 12 })).toEqual({
      ok: true,
      data: { ext: "txt" },
    });
    expect(validateUpload({ name: "notes.md", size: 12 })).toEqual({
      ok: true,
      data: { ext: "md" },
    });
  });

  it("treats the extension case-insensitively and normalises it for the parser", () => {
    // The ext returned here selects the parser downstream, so it must come
    // back lowercased or an uppercase .MD would be parsed as plain text.
    expect(validateUpload({ name: "NOTES.MD", size: 12 })).toEqual({
      ok: true,
      data: { ext: "md" },
    });
    expect(validateUpload({ name: "Notes.TxT", size: 12 })).toEqual({
      ok: true,
      data: { ext: "txt" },
    });
  });

  it("uses the final extension of a multi-dotted name", () => {
    expect(validateUpload({ name: "archive.md.exe", size: 12 }).ok).toBe(false);
    expect(validateUpload({ name: "notes.2026.md", size: 12 }).ok).toBe(true);
  });
});

describe("titleFromFilename", () => {
  it("strips the extension and the surrounding whitespace", () => {
    expect(titleFromFilename("  Q3 Roadmap.md  ")).toBe("Q3 Roadmap");
    expect(titleFromFilename("notes.2026.txt")).toBe("notes.2026");
  });

  it("ignores any directory prefix the browser reports", () => {
    expect(titleFromFilename("Documents/work/Q3 Roadmap.md")).toBe("Q3 Roadmap");
  });

  it("clamps to the 200 characters the title column and titleSchema allow", () => {
    const title = titleFromFilename(`${"x".repeat(500)}.md`);
    expect(title).toHaveLength(200);
  });

  it("falls back to 'Untitled document' when nothing usable is left", () => {
    expect(titleFromFilename("")).toBe("Untitled document");
    expect(titleFromFilename("   .md")).toBe("Untitled document");
    expect(titleFromFilename("   ")).toBe("Untitled document");
  });

  it("treats a leading-dot name as a filename without an extension", () => {
    // ".md" has its only dot at index 0, which is the dotfile convention: the
    // whole string is the name. It is a legal title, so it is kept as-is
    // rather than folded into the fallback.
    expect(titleFromFilename(".md")).toBe(".md");
  });
});

describe("validateContent", () => {
  it("accepts a real document produced by the import pipeline", () => {
    const doc = markdownToDoc("# Heading\n\nBody **text**.");
    expect(validateContent(doc)).toEqual({ ok: true, data: doc });
  });

  it("accepts the empty document", () => {
    expect(validateContent(EMPTY_DOC).ok).toBe(true);
  });

  it("rejects content containing a node type the editor schema does not declare", () => {
    // This is the assertion that protects against silent data loss, not a
    // rendering glitch. ProseMirror throws on an unknown node type, Tiptap
    // catches that and hands back an EMPTY document — so an unvalidated write
    // blanks the editor, and the next autosave persists that blank over the
    // user's real content. Rejecting the write is the only recoverable
    // outcome.
    const result = validateContent({ type: "doc", content: [{ type: "not-a-real-node" }] });
    expect(result.ok).toBe(false);
  });

  it("rejects anything that is not a ProseMirror doc node", () => {
    expect(validateContent(null).ok).toBe(false);
    expect(validateContent("<p>hello</p>").ok).toBe(false);
    expect(validateContent({ type: "paragraph" }).ok).toBe(false);
  });

  it("rejects content past the stored-size limit", () => {
    const huge = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "x".repeat(600_000) }] }],
    };
    expect(validateContent(huge).ok).toBe(false);
  });
});

describe("docIdSchema", () => {
  // Regression: z.uuid() enforces RFC 4122 version/variant bits, which is a
  // stricter question than Postgres asks. Using it here rejected the seed's
  // readable fixed ids before the query ran, so every seeded document 404'd
  // for its own owner. The guard only needs to keep malformed input away from
  // Postgres, where it would raise 22P02.
  it("accepts the readable fixed ids used by the seed", () => {
    expect(docIdSchema.safeParse("00000000-0000-0000-0000-000000000001").success).toBe(true);
  });

  it("accepts a standard v4 uuid", () => {
    expect(docIdSchema.safeParse(randomUUID()).success).toBe(true);
  });

  it("rejects anything Postgres would choke on", () => {
    for (const bad of ["", "not-a-uuid", "1234", "00000000-0000-0000-0000", "'; drop table documents; --"]) {
      expect(docIdSchema.safeParse(bad).success).toBe(false);
    }
  });
});
