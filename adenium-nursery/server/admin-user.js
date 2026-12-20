import { randomUUID } from "node:crypto";
import { openStore } from "./store.js";
import { cleanEmail } from "./auth.js";

const args = process.argv.slice(2);
if (!args.includes("--email"))
  throw new Error(
    "Use --email owner@example.com; add --reset-mfa only for account recovery.",
  );
const email = cleanEmail(args[args.indexOf("--email") + 1]);
const store = await openStore(process.env.DATABASE_URL);
try {
  await store.transaction(async () => {
    await store.db.exec(
      "INSERT INTO users(id,email,role,created) VALUES($1,$2,'admin',$3) ON CONFLICT(email) DO UPDATE SET role='admin'",
      [randomUUID(), email, Date.now()],
    );
    const user = await store.db.one("SELECT id FROM users WHERE email=$1", [
      email,
    ]);
    if (args.includes("--reset-mfa"))
      await store.db.exec(
        "UPDATE users SET totp_secret=NULL,totp_last_step=-1 WHERE id=$1",
        [user.id],
      );
    await store.db.exec("DELETE FROM auth_sessions WHERE user_id=$1", [
      user.id,
    ]);
    await store.audit(
      "server-console",
      `owner:${user.id}:${args.includes("--reset-mfa") ? "reset-mfa" : "grant"}`,
    );
  });
  console.log(
    "Owner access prepared. Sign in with the email code, then set up or verify your authenticator. Previous sessions were revoked.",
  );
} finally {
  await store.db.close();
}
