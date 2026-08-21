import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { documents, documentShares, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import Header from "@/components/Header";
import NewDocForm from "@/components/docs/NewDocForm";
import { UploadButton } from "@/components/docs/UploadButton";
import DocCard from "@/components/docs/DocCard";

/**
 * Two separate, explicitly-columned queries rather than one OR-joined query:
 * an OR-join between "I own it" and "it's shared with me" would duplicate a
 * row for every share on a document, and would still need the same client
 * split into two sections afterward. Querying twice does that split in SQL
 * instead of in application code, and keeps each query's WHERE clause a
 * simple, indexable equality (see documents_owner_idx / shares_user_idx).
 *
 * Neither query selects `content` or `email` — this is a list view, and
 * shipping the full ProseMirror document or another user's email address
 * across the server/client boundary for a title-and-timestamp card would be
 * pure overexposure.
 */
export default async function DocsPage() {
  const user = await requireUser();
  const db = getDb();

  const [owned, shared] = await Promise.all([
    db
      .select({
        id: documents.id,
        title: documents.title,
        updatedAt: documents.updatedAt,
      })
      .from(documents)
      .where(eq(documents.ownerId, user.id))
      .orderBy(desc(documents.updatedAt)),
    db
      .select({
        id: documents.id,
        title: documents.title,
        updatedAt: documents.updatedAt,
        ownerName: users.name,
      })
      .from(documents)
      .innerJoin(documentShares, eq(documentShares.documentId, documents.id))
      .innerJoin(users, eq(users.id, documents.ownerId))
      .where(eq(documentShares.userId, user.id))
      .orderBy(desc(documents.updatedAt)),
  ]);

  return (
    <div className="min-h-screen bg-background">
      <Header user={user} />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold text-foreground">
            Documents
          </h1>
          <div className="flex items-center gap-3">
            <NewDocForm />
            <UploadButton />
          </div>
        </div>

        <section className="mt-10">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">
            My documents
          </h2>
          {owned.length === 0 ? (
            <p className="mt-4 text-sm text-muted">
              No documents yet — create one or import a file.
            </p>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {owned.map((doc) => (
                <DocCard key={doc.id} doc={doc} kind="owned" canDelete />
              ))}
            </div>
          )}
        </section>

        <section className="mt-12">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">
            Shared with me
          </h2>
          {shared.length === 0 ? (
            <p className="mt-4 text-sm text-muted">
              Nothing has been shared with you yet.
            </p>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {shared.map((doc) => (
                <DocCard
                  key={doc.id}
                  doc={doc}
                  kind="shared"
                  ownerName={doc.ownerName}
                />
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
