import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex flex-1 items-center justify-center px-6 py-24">
      <div className="w-full max-w-md text-center">
        <p className="text-sm font-medium text-accent">404</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">
          Page not found
        </h1>
        <p className="mt-3 text-sm text-muted">
          The page you&rsquo;re looking for doesn&rsquo;t exist or may have
          moved.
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
