"use client";

import type { ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";

type ToolButtonProps = {
  label: ReactNode;
  title: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
};

function ToolButton({
  label,
  title,
  active = false,
  disabled = false,
  onClick,
}: ToolButtonProps) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      // Without this the mousedown blurs the editor before the command runs,
      // which collapses the selection the command was meant to act on.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-md border px-2 text-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${
        active
          ? "border-accent bg-accent font-semibold text-white"
          : "border-transparent text-foreground hover:bg-background"
      }`}
    >
      {label}
    </button>
  );
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />;
}

export default function Toolbar({ editor }: { editor: Editor }) {
  /**
   * Tiptap v3 defaults `shouldRerenderOnTransaction` to false, so a component
   * that reads `editor.isActive(...)` during render subscribes to nothing: the
   * buttons would render their state once and then never light up again.
   * `useEditorState` is the subscription.
   */
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      h1: e.isActive("heading", { level: 1 }),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      paragraph: e.isActive("paragraph"),
      bulletList: e.isActive("bulletList"),
      orderedList: e.isActive("orderedList"),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="flex flex-wrap items-center gap-0.5"
    >
      <ToolButton
        title="Bold"
        label={<span className="font-bold">B</span>}
        active={s.bold}
        onClick={() => editor.chain().focus().toggleBold().run()}
      />
      <ToolButton
        title="Italic"
        label={<span className="italic">I</span>}
        active={s.italic}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      />
      <ToolButton
        title="Underline"
        label={<span className="underline">U</span>}
        active={s.underline}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      />

      <Divider />

      <ToolButton
        title="Heading 1"
        label="H1"
        active={s.h1}
        onClick={() =>
          editor.chain().focus().toggleHeading({ level: 1 }).run()
        }
      />
      <ToolButton
        title="Heading 2"
        label="H2"
        active={s.h2}
        onClick={() =>
          editor.chain().focus().toggleHeading({ level: 2 }).run()
        }
      />
      <ToolButton
        title="Heading 3"
        label="H3"
        active={s.h3}
        onClick={() =>
          editor.chain().focus().toggleHeading({ level: 3 }).run()
        }
      />
      <ToolButton
        title="Body text"
        label="¶"
        active={s.paragraph}
        onClick={() => editor.chain().focus().setParagraph().run()}
      />

      <Divider />

      <ToolButton
        title="Bullet list"
        label="• List"
        active={s.bulletList}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      />
      <ToolButton
        title="Numbered list"
        label="1. List"
        active={s.orderedList}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      />

      <Divider />

      <ToolButton
        title="Undo"
        label="↶"
        disabled={!s.canUndo}
        onClick={() => editor.chain().focus().undo().run()}
      />
      <ToolButton
        title="Redo"
        label="↷"
        disabled={!s.canRedo}
        onClick={() => editor.chain().focus().redo().run()}
      />
    </div>
  );
}
