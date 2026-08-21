"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { importFile } from "@/actions/upload";
import { ACCEPT_ATTR, UPLOAD_HINT, validateUpload } from "@/lib/validation";

/**
 * Client-side pre-check exists for a reason beyond convenience: a file over
 * the Server Action body limit never reaches importFile at all — Next fails
 * the request with an opaque framework error first. This is the only place a
 * friendly "file too large" message is possible for that case.
 */
export function UploadButton() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();
  const [pendingText, setPendingText] = useState(false);

  function reset() {
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const precheck = validateUpload({ name: file.name, size: file.size });
    if (!precheck.ok) {
      toast.error(precheck.error);
      reset();
      return;
    }

    const formData = new FormData();
    formData.set("file", file);

    setPendingText(true);
    startTransition(async () => {
      try {
        const result = await importFile(formData);
        // A successful import redirects server-side and never returns here.
        if (result && !result.ok) {
          toast.error(result.error);
        }
      } finally {
        setPendingText(false);
        reset();
      }
    });
  }

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isPending}
        className="rounded-md border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-white disabled:opacity-60"
      >
        {isPending || pendingText ? "Importing…" : "Import a file"}
      </button>
      <span className="text-sm text-muted">{UPLOAD_HINT}</span>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTR}
        onChange={handleChange}
        className="hidden"
      />
    </div>
  );
}
