import Link from "next/link";
import RelativeTime from "@/components/RelativeTime";
import DeleteDocButton from "@/components/docs/DeleteDocButton";

type DocCardProps = {
  doc: { id: string; title: string; updatedAt: Date };
  kind: "owned" | "shared";
  ownerName?: string;
  canDelete?: boolean;
};

/**
 * The delete control is a sibling of the `<Link>`, not a child of it — an
 * interactive `<button>` nested inside an `<a>` is invalid HTML and, more
 * practically, would fire the navigation on every click regardless of which
 * element the pointer landed on. The Link only wraps the title/meta block, so
 * the delete button (absolutely positioned in the corner) sits outside its
 * click target entirely rather than needing stopPropagation tricks.
 */
export default function DocCard({
  doc,
  kind,
  ownerName,
  canDelete = false,
}: DocCardProps) {
  const badgeLabel = kind === "owned" ? "Owned" : `Shared by ${ownerName ?? "someone"}`;

  return (
    <div className="group relative rounded-lg border border-border bg-surface p-4 transition-colors hover:border-accent hover:shadow-sm">
      <Link href={`/docs/${doc.id}`} className="block pr-6">
        <h3 className="truncate font-medium text-foreground">
          {doc.title}
        </h3>
        <div className="mt-3 flex items-center gap-2 text-xs">
          <span
            className={
              kind === "owned"
                ? "rounded-full border border-border px-2 py-0.5 text-muted"
                : "truncate rounded-full border border-border px-2 py-0.5 text-muted"
            }
          >
            {badgeLabel}
          </span>
          <span className="text-muted">
            <RelativeTime date={doc.updatedAt} />
          </span>
        </div>
      </Link>
      {canDelete && (
        <div className="absolute right-3 top-3">
          <DeleteDocButton docId={doc.id} title={doc.title} />
        </div>
      )}
    </div>
  );
}
