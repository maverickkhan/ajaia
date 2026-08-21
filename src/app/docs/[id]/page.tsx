import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { requireDocumentAccess } from "@/lib/access";
import Header from "@/components/Header";
import Editor from "@/components/editor/Editor";

type Params = { id: string };

/**
 * generateMetadata and the page body both need the document, and neither
 * `requireDocumentAccess` nor the underlying Drizzle call is deduped on its
 * own — wrapping it in React's per-request cache() means the two call sites
 * share a single owner/share join instead of paying for it twice.
 */
const getDocAccess = cache((id: string) => requireDocumentAccess(id, "read"));

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { id } = await params;
  const access = await getDocAccess(id);
  return access ? { title: access.doc.title } : {};
}

export default async function DocumentPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { id } = await params;

  // requireUser() must run first: requireDocumentAccess() also returns null
  // when there is no session at all, so checking it alone would 404 a
  // logged-out visitor who follows a shared document link instead of
  // sending them to /login.
  const user = await requireUser();

  const access = await getDocAccess(id);
  // A document that doesn't exist and a document that exists but isn't
  // accessible to this user must render identically — anything else turns
  // this route into an oracle for which document ids are real.
  if (!access) notFound();

  const { doc, shares, level } = access;

  const allUsers = await getDb()
    .select({ id: users.id, name: users.name })
    .from(users);

  return (
    <div className="flex flex-1 flex-col">
      <Header user={user} />
      <main className="flex flex-1 flex-col">
        <Editor
          docId={doc.id}
          initialTitle={doc.title}
          initialContent={doc.content}
          initialVersion={doc.version}
          level={level}
          shares={shares}
          allUsers={allUsers}
          currentUserId={user.id}
        />
      </main>
    </div>
  );
}
