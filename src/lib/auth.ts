import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users, type User } from "@/db/schema";

export const SESSION_COOKIE = "ajaia_user";

/**
 * Auth is deliberately simulated: an unsigned cookie holding a seeded user id,
 * as the assignment permits. It is validated against the users table on every
 * read, so a stale cookie (e.g. after a reseed) resolves to "logged out"
 * rather than to a phantom session.
 */
export async function getSessionUser(): Promise<User | null> {
  const store = await cookies();
  const id = store.get(SESSION_COOKIE)?.value;
  if (!id) return null;
  const rows = await getDb()
    .select()
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  return rows[0] ?? null;
}

/** For pages. Redirects to /login rather than 404ing a logged-out visitor. */
export async function requireUser(): Promise<User> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}
