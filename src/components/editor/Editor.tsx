"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { EditorContent, useEditor } from "@tiptap/react";
import { ShareDialog } from "@/components/docs/ShareDialog";
import { extensions, type JSONContent } from "@/lib/editor";
import type { AccessLevel } from "@/lib/access";
import type { DocJSON } from "@/db/schema";
import SaveStatus from "./SaveStatus";
import Toolbar from "./Toolbar";
import { useAutosave } from "./useAutosave";

type EditorProps = {
  docId: string;
  initialTitle: string;
  initialContent: DocJSON;
  initialVersion: number;
  level: AccessLevel;
  shares: string[];
  allUsers: { id: string; name: string }[];
  currentUserId: string;
};

export default function Editor({
  docId,
  initialTitle,
  initialContent,
  initialVersion,
  level,
  shares,
  allUsers,
  currentUserId,
}: EditorProps) {
  const [title, setTitle] = useState(initialTitle);
  const [contentError, setContentError] = useState<string | null>(null);

  /**
   * One autosave instance for the whole document surface. The title input and
   * the body must share it: two instances would each hold their own version
   * ref, so a title save and a content save would invalidate each other's
   * version on every interleaved edit and conflict against themselves.
   */
  const { state, scheduleSave, keepMine } = useAutosave(docId, initialVersion);

  /**
   * When the stored content does not fit the schema, Tiptap reports it here
   * and renders an empty document. Persisting anything from that empty editor
   * would overwrite the real content with nothing, so this ref gates every
   * save — checked inside `onUpdate` rather than via state because `onUpdate`
   * runs from a closure created at editor construction.
   */
  const contentBrokenRef = useRef(false);

  /** The last title the server accepted, to restore if the field is emptied. */
  const savedTitleRef = useRef(initialTitle);

  const editor = useEditor({
    immediatelyRender: false, // mandatory under SSR: no DOM during prerender.
    // Without these two, invalid stored content is swallowed silently and the
    // user is shown a blank document with no indication anything is wrong.
    enableContentCheck: true,
    onContentError: ({ error }) => {
      contentBrokenRef.current = true;
      setContentError(error.message);
    },
    extensions,
    // DocJSON keeps its children as `unknown[]` on purpose — the schema is not
    // where ProseMirror's shape gets asserted. `enableContentCheck` above is
    // what actually validates this, at the only place that can: the schema.
    content: initialContent as JSONContent,
    onUpdate: ({ editor: e }) => {
      if (contentBrokenRef.current) return;
      scheduleSave({ content: e.getJSON() as DocJSON });
    },
    editorProps: {
      attributes: {
        class: "focus:outline-none",
        "aria-label": "Document body",
      },
    },
  });

  useEffect(() => {
    // Belt and braces around the `onUpdate` guard: a document we could not
    // parse is not a document the user should be able to type over.
    if (editor && contentError !== null) editor.setEditable(false);
  }, [editor, contentError]);

  const onTitleChange = useCallback(
    (value: string) => {
      setTitle(value);
      // An empty title fails validation server-side; rather than flash an
      // error while the field is mid-retype, just don't save until it has
      // something in it.
      if (value.trim().length === 0) return;
      savedTitleRef.current = value;
      scheduleSave({ title: value });
    },
    [scheduleSave],
  );

  const onTitleBlur = useCallback(() => {
    if (title.trim().length === 0) setTitle(savedTitleRef.current);
  }, [title]);

  const reload = useCallback(() => window.location.reload(), []);

  return (
    <div className="min-h-screen bg-background pb-32">
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-4 px-6">
          <Link
            href="/docs"
            className="shrink-0 text-sm text-muted transition hover:text-foreground"
          >
            ← All documents
          </Link>
          <div className="ml-auto flex items-center gap-4">
            <SaveStatus state={state} onKeepMine={keepMine} onReload={reload} />
            {level === "owner" && (
              <ShareDialog
                docId={docId}
                shares={shares}
                allUsers={allUsers}
                currentUserId={currentUserId}
              />
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-6 pt-10">
        <input
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          onBlur={onTitleBlur}
          maxLength={200}
          aria-label="Document title"
          placeholder="Untitled document"
          className="w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-3xl font-semibold tracking-tight text-foreground outline-none transition placeholder:text-muted/60 hover:border-border focus:border-accent focus:bg-surface"
        />
        {level === "editor" && (
          <p className="px-2 pt-2 text-sm text-muted">
            Shared with you — you can edit this document.
          </p>
        )}
      </div>

      {editor ? (
        <>
          <div className="sticky top-14 z-10 mt-6 border-y border-border bg-surface/95 backdrop-blur">
            <div className="mx-auto max-w-3xl px-5 py-2">
              <Toolbar editor={editor} />
            </div>
          </div>

          <div className="mx-auto max-w-3xl px-6 py-8">
            {contentError !== null && (
              <div
                role="alert"
                className="mb-6 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
              >
                <p className="font-medium">
                  This document couldn&apos;t be opened.
                </p>
                <p className="mt-1 text-red-700">
                  Its stored content doesn&apos;t match the editor&apos;s
                  format, so it has been left untouched and editing is
                  disabled. ({contentError})
                </p>
              </div>
            )}
            {/* Tailwind's preflight zeroes heading sizes and list markers, so
                without `prose` every heading and bullet would render as a
                plain paragraph — correct data, broken-looking document. */}
            <div className="prose prose-zinc max-w-none">
              <EditorContent editor={editor} />
            </div>
          </div>
        </>
      ) : (
        <div
          className="mx-auto mt-6 max-w-3xl px-6 py-8"
          aria-hidden="true"
        >
          <div className="h-10 w-full animate-pulse rounded-md bg-surface" />
          <div className="mt-8 space-y-3">
            <div className="h-4 w-11/12 animate-pulse rounded bg-surface" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-surface" />
            <div className="h-4 w-9/12 animate-pulse rounded bg-surface" />
          </div>
        </div>
      )}
    </div>
  );
}

// Also exported by name so the document page can import it either way.
export { Editor };
