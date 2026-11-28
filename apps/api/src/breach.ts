import { createHash } from "node:crypto";

const HIBP_API_URL = process.env.HIBP_API_URL ?? "https://api.pwnedpasswords.com";

export type BreachCheck = (password: string) => Promise<boolean>;

/**
 * HIBP k-anonymity: only the first five hex characters of the SHA-1 leave the process.
 * Fails open, because a password check must not take sign-in flows down with the upstream.
 */
export const isPasswordBreached: BreachCheck = async (password) => {
  const sha1 = createHash("sha1").update(password).digest("hex").toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);
  try {
    const base = (process.env.HIBP_API_URL ?? HIBP_API_URL).replace(/\/+$/, "");
    const res = await fetch(`${base}/range/${prefix}`, { headers: { "Add-Padding": "true" }, signal: AbortSignal.timeout(3000) });
    if (!res.ok) return false;
    const body = await res.text();
    return body.split("\n").some((line) => {
      const [hash, count] = line.trim().split(":");
      return hash === suffix && Number(count) > 0;
    });
  } catch {
    return false;
  }
};
