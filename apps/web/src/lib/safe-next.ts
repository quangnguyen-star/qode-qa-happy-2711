/** Accept only same-origin relative paths ("/x?y"); anything else is dropped. */
export function safeNext(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return null;
  if (/^\/(login|signup)(?:[/?#]|$)/.test(raw)) return null;
  return raw;
}

export function loginUrlForExpiry(currentPath: string): string {
  const next = safeNext(currentPath);
  return next ? `/login?expired=1&next=${encodeURIComponent(next)}` : "/login?expired=1";
}

/** The sign-in page for a signed-out visit to `currentPath`, which it asks to return to once signed in. */
export function loginUrlFor(currentPath: string): string {
  const next = safeNext(currentPath);
  return next ? `/login?next=${encodeURIComponent(next)}` : "/login";
}
