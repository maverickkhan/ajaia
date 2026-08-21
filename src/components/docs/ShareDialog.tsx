"use client";

import { useId, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { shareDocument, unshareDocument } from "@/actions/sharing";

type Person = { id: string; name: string };

type ShareDialogProps = {
  docId: string;
  shares: string[];
  allUsers: Person[];
  currentUserId: string;
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

/**
 * The collaborator list arrives as a prop from the server page, which already
 * loaded it for the access check. There is deliberately no "get collaborators"
 * server action: such an action would have to accept a document id from the
 * client, and any logged-in user could then enumerate the collaborators of any
 * document — and confirm which ids exist — without having access to it.
 *
 * A picker over the seeded users, not a free-text id field, for the same
 * reason: nothing here lets the caller probe for who or what exists.
 */
export function ShareDialog({
  docId,
  shares,
  allUsers,
  currentUserId,
}: ShareDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [isPending, startTransition] = useTransition();
  const [pendingId, setPendingId] = useState<string | null>(null);

  // Optimistic mirror of the server's share list. Each successful action
  // revalidates the page, which pushes a fresh `shares` prop down; when that
  // arrives it wins, so a rejected or raced write can never leave the list
  // showing something the database does not agree with.
  const serverKey = [...shares].sort().join(",");
  const [syncedKey, setSyncedKey] = useState(serverKey);
  const [shared, setShared] = useState<string[]>(shares);
  if (serverKey !== syncedKey) {
    setSyncedKey(serverKey);
    setShared(shares);
  }

  const others = useMemo(
    () => allUsers.filter((u) => u.id !== currentUserId),
    [allUsers, currentUserId],
  );

  function toggle(person: Person) {
    const wasShared = shared.includes(person.id);
    const previous = shared;
    setShared(
      wasShared
        ? previous.filter((id) => id !== person.id)
        : [...previous, person.id],
    );
    setPendingId(person.id);

    startTransition(async () => {
      const result = wasShared
        ? await unshareDocument(docId, person.id)
        : await shareDocument(docId, person.id);
      setPendingId(null);
      if (!result.ok) {
        setShared(previous);
        toast.error(result.error);
        return;
      }
      toast.success(
        wasShared
          ? `${person.name} no longer has access.`
          : `Shared with ${person.name}.`,
      );
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-surface"
      >
        Share
        {shared.length > 0 && (
          <span className="rounded-full bg-surface px-1.5 py-0.5 text-xs font-semibold text-muted tabular-nums">
            {shared.length}
          </span>
        )}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={() => setPendingId(null)}
        className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl border border-border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/40"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold">
              Share document
            </h2>
            <p className="mt-1 text-sm text-muted">
              People you share with can view and edit this document. Only you
              can share or delete it.
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close share dialog"
            className="-mr-1 -mt-1 shrink-0 rounded-md p-1.5 text-muted transition-colors hover:bg-surface hover:text-foreground"
          >
            <svg
              viewBox="0 0 20 20"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </div>

        {others.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted">
            There is nobody else to share this with yet.
          </p>
        ) : (
          <ul className="max-h-72 overflow-y-auto p-2">
            {others.map((person) => {
              const isShared = shared.includes(person.id);
              return (
                <li
                  key={person.id}
                  className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-surface"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="grid size-8 shrink-0 place-items-center rounded-full bg-surface text-xs font-semibold text-muted"
                    >
                      {initials(person.name)}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">
                        {person.name}
                      </span>
                      <span className="block text-xs text-muted">
                        {isShared ? "Can edit" : "No access"}
                      </span>
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => toggle(person)}
                    disabled={isPending}
                    aria-label={
                      isShared
                        ? `Remove ${person.name}`
                        : `Share with ${person.name}`
                    }
                    className={
                      isShared
                        ? "shrink-0 rounded-md border border-border px-2.5 py-1 text-sm text-muted transition-colors hover:text-foreground disabled:opacity-50"
                        : "shrink-0 rounded-md bg-accent px-2.5 py-1 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                    }
                  >
                    {pendingId === person.id ? "…" : isShared ? "Remove" : "Add"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex justify-end border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="rounded-md px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-foreground"
          >
            Done
          </button>
        </div>
      </dialog>
    </>
  );
}

export default ShareDialog;
