"use client";

import { useEffect } from "react";
import Link from "next/link";

/**
 * Root error boundary. In production Next masks the thrown message into a
 * digest (a server action rejecting, an unhandled render failure, etc.), so
 * this stays generic and leans on the digest as the only correlator a user
 * can hand support.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex flex-1 items-center justify-center px-6 py-24">
      <div className="w-full max-w-md text-center">
        <h1 className="text-2xl font-semibold text-foreground">
          Something went wrong
        </h1>
        <p className="mt-3 text-sm text-muted">
          An unexpected error interrupted this page. Nothing you had saved
          was lost — try again, or head back to your documents.
        </p>
        <div className="mt-8 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-10 items-center justify-center rounded-md bg-accent px-5 text-sm font-medium text-white transition-colors hover:opacity-90"
          >
            Try again
          </button>
          <Link
            href="/docs"
            className="inline-flex h-10 items-center justify-center rounded-md border border-border px-5 text-sm font-medium text-foreground transition-colors hover:bg-surface"
          >
            Back to documents
          </Link>
        </div>
        {error.digest && (
          <p className="mt-6 text-xs text-muted">Error ID: {error.digest}</p>
        )}
      </div>
    </div>
  );
}
