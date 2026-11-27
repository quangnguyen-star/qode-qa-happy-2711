import { randomBytes } from "node:crypto";
import { hashPassword, issueSession } from "./auth";
import { createDbStore } from "./store";

/** Prints a session cookie value for the given user, creating the user first. Used by bin/qa-login. */
async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error("usage: qa-mint <email>");
  const store = createDbStore();
  let user = await store.findUserByEmail(email);
  if (!user) {
    // No one signs in with this password: the QA user is only ever reached through a minted session.
    await store.createUser(email, await hashPassword(randomBytes(32).toString("hex")));
    user = await store.findUserByEmail(email);
  }
  if (!user) throw new Error("could not create the QA user");
  const { token } = await issueSession(store, user.id);
  process.stdout.write(`${token}\n`);
}

main().then(
  () => process.exit(0),
  (err) => {
    process.stderr.write(`qa-mint: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  },
);
