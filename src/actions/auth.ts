"use server";

import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { SESSION_COOKIE } from "@/lib/auth";

const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 30,
};

/**
 * Simulated sign-in: no password, just a claim of identity. The id is
 * validated against the users table before the cookie is set — an
 * unvalidated cookie would make getSessionUser reject it on the very next
 * request, bouncing the visitor between /docs and /login with no visible
 * error.
 */
export async function signInAs(userId: string): Promise<void> {
  const rows = await getDb()
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (rows.length === 0) {
    redirect("/login");
  }

  const store = await cookies();
  store.set(SESSION_COOKIE, userId, SESSION_COOKIE_OPTIONS);

  redirect("/docs");
}

export async function signOut(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);

  redirect("/login");
}
