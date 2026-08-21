import Link from "next/link";

/**
 * Reached both when the id doesn't exist and when it does but this user has
 * no access to it — requireDocumentAccess() collapses those cases on
 * purpose, so the copy here stays deliberately ambiguous between them.
 */
export default function DocumentNotFound() {
  return (
    <div className="flex flex-1 items-center justify-center px-6 py-24">
      <div className="w-full max-w-md text-center">
        <h1 className="text-2xl font-semibold text-foreground">
          Document not found
        </h1>
        <p className="mt-3 text-sm text-muted">
          It may have been deleted, or you may not have access to it.
        </p>
        <Link
          href="/docs"
          className="mt-8 inline-flex h-10 items-center justify-center rounded-md bg-accent px-5 text-sm font-medium text-white transition-colors hover:opacity-90"
        >
          Back to documents
        </Link>
      </div>
    </div>
  );
}
