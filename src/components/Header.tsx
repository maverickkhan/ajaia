import Link from "next/link";
import { signOut } from "@/actions/auth";
import type { User } from "@/db/schema";

export default function Header({ user }: { user: User }) {
  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-3">
        <Link href="/docs" className="text-sm font-semibold text-foreground">
          Ajaia Docs
        </Link>
        <div className="flex items-center gap-4">
          <span className="text-sm text-muted">{user.name}</span>
          <form action={signOut}>
            <button
              type="submit"
              className="rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-surface"
            >
              Switch user
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
