import { createDocument } from "@/actions/documents";

/**
 * `createDocument` takes no arguments and redirects into the new doc on
 * success, so this is a bare form with a single submit button rather than
 * anything with client-side state.
 */
export default function NewDocForm() {
  return (
    <form action={createDocument}>
      <button
        type="submit"
        className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
      >
        New document
      </button>
    </form>
  );
}
