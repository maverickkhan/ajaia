"use client";

import type { SaveState } from "./useAutosave";

type SaveStatusProps = {
  state: SaveState;
  onKeepMine: () => void;
  onReload: () => void;
};

/**
 * Autosave feedback. The badge lives inline in the header; the two terminal
 * states also raise a fixed banner, because a conflict is not a status — it is
 * a decision the user has to make before their work can land.
 */
export default function SaveStatus({
  state,
  onKeepMine,
  onReload,
}: SaveStatusProps) {
  return (
    <>
      <span
        className="text-sm text-muted"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {state.kind === "saved" && "Saved"}
        {state.kind === "saving" && "Saving…"}
        {state.kind === "error" && (
          <span className="flex flex-col items-end text-right text-amber-700">
            <span className="max-w-[16rem] truncate" title={state.message}>
              {state.message}
            </span>
            <span className="text-xs text-amber-600">
              will retry on your next edit
            </span>
          </span>
        )}
        {state.kind === "conflict" && (
          <span className="text-red-600">Not saved</span>
        )}
        {state.kind === "gone" && (
          <span className="text-red-600">Not saved</span>
        )}
      </span>

      {(state.kind === "conflict" || state.kind === "gone") && (
        <div
          role="alert"
          className="fixed inset-x-0 bottom-0 z-50 border-t border-red-200 bg-red-50 px-6 py-4 text-red-900 shadow-[0_-2px_12px_rgba(0,0,0,0.06)]"
        >
          <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-2">
            <p className="text-sm font-medium">
              {/* "by someone else" rather than "in another window": the latter
                  tells the user they did this, which is usually a lie. */}
              {state.kind === "conflict"
                ? "This document was changed by someone else."
                : state.message}
            </p>
            <div className="ml-auto flex items-center gap-2">
              {state.kind === "conflict" && (
                <button
                  type="button"
                  onClick={onKeepMine}
                  className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-900 transition hover:bg-red-100"
                >
                  Keep mine
                </button>
              )}
              <button
                type="button"
                onClick={onReload}
                className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-red-700"
              >
                Reload
              </button>
            </div>
          </div>
          {state.kind === "conflict" && (
            <p className="mx-auto mt-1 max-w-3xl text-xs text-red-700">
              Keep mine overwrites their version with yours. Reload discards
              your unsaved edits.
            </p>
          )}
        </div>
      )}
    </>
  );
}
