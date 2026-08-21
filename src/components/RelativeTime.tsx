"use client";

import { useEffect, useState } from "react";

/**
 * Client Component by necessity: a Server Component would format "N minutes
 * ago" in the server's timezone/clock (UTC on Vercel), which is merely
 * cosmetic for the *relative* string but would desync entirely from the
 * reviewer's own clock skew. More importantly, formatting on the server bakes
 * a value into the HTML that immediately goes stale — "just now" would still
 * read "just now" an hour later since nothing re-renders it.
 *
 * The server and initial client render both emit the same `<time>` shell (an
 * empty relative string) so hydration matches; the actual relative text is
 * filled in by an effect after mount, then kept fresh with an interval.
 */
export default function RelativeTime({ date }: { date: Date | string }) {
  const d = typeof date === "string" ? new Date(date) : date;
  const iso = d.toISOString();
  const [label, setLabel] = useState<string>("");

  useEffect(() => {
    function update() {
      setLabel(formatRelative(d));
    }
    update();
    const id = setInterval(update, 30_000);
    return () => clearInterval(id);
    // `d` is derived fresh from the `date` prop on every render; re-running
    // the effect when the underlying timestamp changes keeps this correct
    // without depending on a new Date identity every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iso]);

  return (
    <time dateTime={iso} title={d.toLocaleString()}>
      {label || " "}
    </time>
  );
}

function formatRelative(d: Date): string {
  const now = Date.now();
  const diffMs = now - d.getTime();
  const diffSec = Math.round(diffMs / 1000);

  if (diffSec < 30) return "just now";

  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin} minute${diffMin === 1 ? "" : "s"} ago`;

  const diffHour = Math.round(diffMin / 60);
  if (diffHour < 24) return `${diffHour} hour${diffHour === 1 ? "" : "s"} ago`;

  const diffDay = Math.round(diffHour / 24);
  if (diffDay < 7) return `${diffDay} day${diffDay === 1 ? "" : "s"} ago`;

  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
