"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getDocumentVersion, saveDocument } from "@/actions/documents";
import { toPlainDoc } from "@/lib/editor";
import type { DocJSON } from "@/db/schema";

export type SaveState =
  | { kind: "saved" }
  | { kind: "saving" }
  /** Transient. The next edit re-sends the payload; there is no retry timer. */
  | { kind: "error"; message: string }
  /** Terminal until the user picks Keep mine or Reload. */
  | { kind: "conflict" }
  /** Terminal, full stop: the document is gone or access was revoked. */
  | { kind: "gone"; message: string };

export type SavePayload = { content?: DocJSON; title?: string };

export type Autosave = {
  state: SaveState;
  scheduleSave: (patch: SavePayload) => void;
  /** Resolve a conflict by re-sending the local edits at the server's version. */
  keepMine: () => void;
  isDirty: boolean;
};

const DEBOUNCE_MS = 500;
/** Ceiling on how long a steady typist can go with nothing persisted. */
const MAX_WAIT_MS = 5_000;

const NETWORK_ERROR = "Couldn't reach the server.";

/**
 * Autosave for a single document. One instance per open document — the version
 * ref below is the whole reason the title input and the editor body must share
 * one hook rather than owning one each.
 */
export function useAutosave(docId: string, initialVersion: number): Autosave {
  const [state, setState] = useState<SaveState>({ kind: "saved" });
  const [isDirty, setIsDirty] = useState(false);

  /**
   * The version the next save will present for the compare-and-swap, updated
   * from every successful response.
   *
   * This is the single most important line in the file. `saveDocument` matches
   * on `version = <what we send>` and increments it, so if this stayed pinned
   * to the initial prop, save #2 of every session would present a version the
   * row no longer has, match zero rows, and be reported as a conflict — with
   * one tab open and nobody else editing. Every document would accept exactly
   * one save and then brick.
   */
  const versionRef = useRef(initialVersion);

  const pendingRef = useRef<SavePayload | null>(null);
  const inFlightRef = useRef(false);
  /** Set on a terminal state: keep collecting edits, stop sending them. */
  const stoppedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** When the oldest still-unsaved edit arrived, for the max-wait ceiling. */
  const oldestEditRef = useRef<number | null>(null);
  const flushRef = useRef<() => void>(() => {});

  const syncDirty = useCallback(() => {
    setIsDirty(pendingRef.current !== null || inFlightRef.current);
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const flush = useCallback(() => {
    clearTimer();
    // At most one save in flight. Anything queued behind this one goes out
    // when it resolves, so dropping out here never loses an edit.
    if (stoppedRef.current || inFlightRef.current) return;

    const patch = pendingRef.current;
    if (!patch) return;

    pendingRef.current = null;
    oldestEditRef.current = null;
    inFlightRef.current = true;
    setState({ kind: "saving" });
    setIsDirty(true);

    void saveDocument({ docId, version: versionRef.current, ...patch })
      .then((res) => {
        inFlightRef.current = false;

        if (res.ok) {
          versionRef.current = res.data.version;
          setState({ kind: "saved" });
          syncDirty();
          // Edits that arrived while this request was open go out now.
          if (pendingRef.current) flushRef.current();
          return;
        }

        if (res.code === "gone") {
          // Nothing will ever persist this payload, so drop it rather than
          // leave the tab under an unresolvable beforeunload prompt.
          stoppedRef.current = true;
          pendingRef.current = null;
          syncDirty();
          setState({ kind: "gone", message: res.error });
          return;
        }

        // Put the attempted patch back *underneath* anything newer, so the
        // retry re-sends it and keystrokes made during the request still win.
        pendingRef.current = { ...patch, ...pendingRef.current };
        syncDirty();

        if (res.code === "conflict") {
          stoppedRef.current = true;
          setState({ kind: "conflict" });
          return;
        }

        // Deliberately no retry timer. A write can commit and lose its
        // response; a timed retry would then present the pre-write version,
        // match zero rows, and turn a network blip into a permanent false
        // conflict. The user's next edit is the retry.
        setState({ kind: "error", message: res.error });
      })
      .catch(() => {
        // A rejected action means the request never produced a result — the
        // write may or may not have landed, which is exactly why we wait for
        // an edit rather than retrying on a timer.
        inFlightRef.current = false;
        pendingRef.current = { ...patch, ...pendingRef.current };
        syncDirty();
        setState({ kind: "error", message: NETWORK_ERROR });
      });
  }, [clearTimer, docId, syncDirty]);

  // Keep the ref pointing at the live flush so the recursive follow-up call
  // above, and the listeners registered once below, never go stale.
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const scheduleSave = useCallback(
    (patch: SavePayload) => {
      // Merge, never replace: a title edit queued behind an in-flight content
      // save would otherwise silently drop the content.
      pendingRef.current = {
        ...pendingRef.current,
        ...patch,
        ...(patch.content ? { content: toPlainDoc(patch.content) } : {}),
      };
      setIsDirty(true);

      // After a conflict we keep accumulating edits — so "Keep mine" ships
      // everything typed since, not just the payload that lost the race — but
      // we stop firing saves that we know would fail the same way.
      if (stoppedRef.current) return;

      if (oldestEditRef.current === null) oldestEditRef.current = Date.now();
      clearTimer();

      // Trailing debounce with a hard ceiling. A trailing-only debounce fires
      // only when the user pauses, so someone typing steadily could go a full
      // minute with nothing persisted; clamping the delay to what is left of
      // the max wait forces a flush mid-flow.
      const elapsed = Date.now() - oldestEditRef.current;
      const delay = Math.max(0, Math.min(DEBOUNCE_MS, MAX_WAIT_MS - elapsed));

      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        flushRef.current();
      }, delay);
    },
    [clearTimer],
  );

  const keepMine = useCallback(() => {
    if (!stoppedRef.current) return;
    setState({ kind: "saving" });

    // saveDocument can't hand back the server's current version without
    // muddying its failure channel, so re-read it and re-present it. The local
    // document is sent whole, so this genuinely overwrites the other writer.
    void getDocumentVersion(docId)
      .then((res) => {
        if (!res.ok) {
          if (res.code === "gone") {
            stoppedRef.current = true;
            pendingRef.current = null;
            syncDirty();
            setState({ kind: "gone", message: res.error });
            return;
          }
          setState({ kind: "conflict" });
          return;
        }

        versionRef.current = res.data.version;
        stoppedRef.current = false;

        if (pendingRef.current) {
          flushRef.current();
        } else {
          setState({ kind: "saved" });
          syncDirty();
        }
      })
      .catch(() => setState({ kind: "conflict" }));
  }, [docId, syncDirty]);

  useEffect(() => {
    return () => {
      clearTimer();
      if (stoppedRef.current || inFlightRef.current) return;
      const patch = pendingRef.current;
      if (!patch) return;
      pendingRef.current = null;
      // Fire and forget on unmount — "back to documents" during the debounce
      // window would otherwise lose whatever was typed last. There is nothing
      // to await into and nothing left to report; issuing it is the point.
      void saveDocument({ docId, version: versionRef.current, ...patch }).catch(
        () => {},
      );
    };
  }, [clearTimer, docId]);

  useEffect(() => {
    // Unlike unload, hiding a tab does not tear the document down: the request
    // is issued and completes normally, so this one genuinely rescues edits.
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flushRef.current();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  useEffect(() => {
    if (!isDirty) return;
    // Server Actions are POSTs with headers and cannot ride sendBeacon, and a
    // closing tab kills the fetch. The browser's own prompt is the honest
    // mitigation rather than pretending the save will land.
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  return { state, scheduleSave, keepMine, isDirty };
}
