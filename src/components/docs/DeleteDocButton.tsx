"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { deleteDocument } from "@/actions/documents";

/**
 * A reviewer exploring the app accumulates several "Untitled document"
 * cards; this is the only way to clear them. `deleteDocument` revalidates
 * `/docs` on success, so a successful delete simply drops the card out of
 * the server-rendered list on the next paint — no local state to reconcile
 * here, only the failure path needs handling.
 */
export default function DeleteDocButton({
  docId,
  title,
}: {
  docId: string;
  title: string;
}) {
  const [isPending, startTransition] = useTransition();

  function handleDelete() {
    const confirmed = window.confirm(
      `Delete "${title}"? This can't be undone.`,
    );
    if (!confirmed) return;

    startTransition(async () => {
      const result = await deleteDocument(docId);
      if (!result.ok) {
        toast.error(result.error);
      }
    });
  }

  return (
    <button
      type="button"
      onClick={handleDelete}
      disabled={isPending}
      aria-label={`Delete ${title}`}
      className="rounded px-2 py-1 text-xs text-muted transition-colors hover:bg-background hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
    >
      {isPending ? "Deleting…" : "Delete"}
    </button>
  );
}
