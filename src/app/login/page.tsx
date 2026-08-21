import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getSessionUser } from "@/lib/auth";
import { signInAs } from "@/actions/auth";

/**
 * Static per-account blurb rather than something derived at request time —
 * deriving it (counting owned/shared docs per user) would mean every login
 * page render does N extra queries for copy that never changes. Keyed by the
 * seeded ids from scripts/seed.ts; anything unrecognized still renders, just
 * without a hint.
 */
const ACCOUNT_HINTS: Record<string, string> = {
  alice: "Owns the welcome document",
  bob: "Has documents shared with them",
  carol: "Owns a document, shares one",
};

export default async function LoginPage() {
  const sessionUser = await getSessionUser();
  if (sessionUser) redirect("/docs");

  const seededUsers = await getDb()
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users);

  return (
    <div className="flex flex-1 items-center justify-center bg-background px-4 py-16">
      <div className="w-full max-w-sm rounded-xl border border-border bg-surface p-8 shadow-sm">
        <h1 className="text-xl font-semibold text-foreground">Ajaia Docs</h1>
        <p className="mt-2 text-sm text-muted">
          Pick a seeded account. There are no passwords; authentication is
          simulated for this demo.
        </p>

        {seededUsers.length === 0 ? (
          <div className="mt-6 rounded-md border border-border bg-background p-4 text-sm text-muted">
            No users found. The database has not been seeded yet — run{" "}
            <code className="rounded bg-surface px-1 py-0.5 font-mono text-[0.85em] text-foreground">
              npm run db:seed
            </code>{" "}
            and reload this page.
          </div>
        ) : (
          <div className="mt-6 flex flex-col gap-3">
            {seededUsers.map((seededUser) => (
              <form key={seededUser.id} action={signInAs.bind(null, seededUser.id)}>
                <button
                  type="submit"
                  className="flex w-full flex-col rounded-md border border-border bg-background px-4 py-3 text-left transition-colors hover:border-accent hover:bg-surface"
                >
                  <span className="text-sm font-medium text-foreground">
                    {seededUser.name}
                  </span>
                  <span className="text-xs text-muted">
                    {ACCOUNT_HINTS[seededUser.id] ?? seededUser.email}
                  </span>
                </button>
              </form>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
