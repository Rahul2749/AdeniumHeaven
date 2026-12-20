import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes, createDecipheriv } from "node:crypto";
import * as OTPAuth from "otpauth";
import { openStore, hash } from "./store.js";
import { createAuth } from "./auth.js";
import { createApp, services } from "./app.js";

async function setup(t) {
  const store = await openStore(":memory:");
  t.after(() => store.db.close());
  let now = Date.now();
  const secret = randomBytes(32),
    messages = [],
    origin = "https://staging.example.test";
  const auth = createAuth({
    db: store.db,
    secret: secret.toString("base64"),
    secure: true,
    from: "nursery@example.test",
    mailer: { sendMail: async (mail) => messages.push(mail) },
    clock: () => now,
  });
  const app = await createApp({ store, auth, origin }),
    server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const client = () => {
    let cookie = "";
    return {
      cookie: () => cookie,
      async request(path, body, headers = {}, method) {
        const response = await fetch(base + path, {
          method: method || (body === undefined ? "GET" : "POST"),
          headers: {
            Origin: origin,
            "Content-Type": "application/json",
            Cookie: cookie,
            ...headers,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        if (response.headers.has("set-cookie"))
          cookie = response.headers.get("set-cookie").split(";")[0];
        return { response, data: await response.json() };
      },
      async login(email) {
        const start = await this.request("/auth/request-code", { email });
        assert.equal(start.response.status, 200);
        const code = messages.at(-1).text.match(/\b\d{6}\b/)[0];
        const result = await this.request("/auth/verify-code", {
          email,
          code,
          role: "admin",
        });
        assert.equal(result.response.status, 200);
        return { code, ...result };
      },
    };
  };
  const decrypt = (sealed) => {
    const b = Buffer.from(sealed, "base64"),
      c = createDecipheriv("aes-256-gcm", secret, b.subarray(0, 12));
    c.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([c.update(b.subarray(28)), c.final()]).toString();
  };
  return {
    store,
    auth,
    client,
    messages,
    advance: (ms) => {
      now += ms;
    },
    code: (base32) =>
      new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(base32) }).generate({
        timestamp: now,
      }),
    decrypt,
  };
}

test("email sign-in uses an opaque secure cookie, consumes codes, and cannot grant owner access", async (t) => {
  const { store, client, messages } = await setup(t),
    c = client();
  const { code, response, data } = await c.login("  Grower@Example.test ");
  assert.equal(data.email, "grower@example.test");
  assert.equal(data.admin, false);
  assert.equal(data.aal, "aal1");
  assert(!("token" in data));
  assert.match(response.headers.get("set-cookie"), /HttpOnly/);
  assert.match(response.headers.get("set-cookie"), /Secure/);
  assert.match(response.headers.get("set-cookie"), /SameSite=Strict/);
  assert.equal(messages[0].to, "grower@example.test");
  assert.equal((await c.request("/me")).data.id, data.id);
  const persisted = await store.db.one("SELECT * FROM auth_sessions");
  assert.equal(
    persisted.token_hash,
    hash(c.cookie().slice("ah_session=".length)),
  );
  assert.notEqual(persisted.token_hash, c.cookie().slice("ah_session=".length));
  assert.equal((await c.request("/admin/products")).response.status, 403);
  assert.equal(
    (await c.request("/auth/verify-code", { email: data.email, code })).response
      .status,
    401,
  );
  await c.request("/logout", {});
  assert.equal((await c.request("/me")).data, null);
  assert.equal(
    (await store.db.one("SELECT count(*) AS n FROM auth_sessions")).n,
    0,
  );
});

test("email code guessing is bounded, expiry/cooldown enforced, and cross-origin login rejected", async (t) => {
  const { store, client, messages, advance } = await setup(t),
    c = client(),
    email = "buyer@example.test";
  assert.equal(
    (
      await c.request(
        "/auth/request-code",
        { email },
        { Origin: "https://evil.example" },
      )
    ).response.status,
    403,
  );
  await c.request("/auth/request-code", { email });
  const code = messages[0].text.match(/\b\d{6}\b/)[0];
  assert.equal(
    (await c.request("/auth/request-code", { email })).response.status,
    429,
  );
  const row = await store.db.one("SELECT * FROM login_codes WHERE email=$1", [
    email,
  ]);
  assert(!JSON.stringify(row).includes(code));
  for (let i = 0; i < 5; i++)
    assert.equal(
      (await c.request("/auth/verify-code", { email, code: "000000" })).response
        .status,
      401,
    );
  assert.equal(
    (await c.request("/auth/verify-code", { email, code })).response.status,
    401,
  );
  assert.equal(
    (
      await store.db.one("SELECT attempts FROM login_codes WHERE email=$1", [
        email,
      ])
    ).attempts,
    5,
  );
  advance(61000);
  await c.request("/auth/request-code", { email });
  const renewed = messages.at(-1).text.match(/\b\d{6}\b/)[0];
  advance(10 * 60000 + 1);
  assert.equal(
    (await c.request("/auth/verify-code", { email, code: renewed })).response
      .status,
    401,
  );
});

test("owner MFA encrypts enrolments, rotates sessions, rejects reused codes and expires elevation", async (t) => {
  const { store, client, decrypt, code, advance } = await setup(t),
    owner = client(),
    email = "owner@example.test";
  await store.db.exec(
    "INSERT INTO users(id,email,role,created) VALUES('owner',$1,'admin',$2)",
    [email, Date.now()],
  );
  await owner.login(email);
  assert.equal((await owner.request("/admin/products")).response.status, 403);
  const setupResult = await owner.request("/auth/mfa/setup", {});
  assert.equal(setupResult.data.enrolled, false);
  assert.match(setupResult.data.qr, /^data:image\/png;base64,/);
  assert(!("uri" in setupResult.data));
  const pending = await store.db.one("SELECT pending_totp FROM auth_sessions");
  const secret = decrypt(pending.pending_totp);
  assert(!pending.pending_totp.includes(secret));
  assert.equal(
    (await store.db.one("SELECT totp_secret FROM users WHERE id=$1", ["owner"]))
      .totp_secret,
    null,
  );
  const oldCookie = owner.cookie(),
    totp = code(secret);
  assert.equal(
    (await owner.request("/auth/mfa/verify", { code: totp })).data.aal,
    "aal2",
  );
  assert.notEqual(oldCookie, owner.cookie());
  assert.equal(
    (await owner.request("/me", undefined, { Cookie: oldCookie })).data,
    null,
  );
  assert.equal((await owner.request("/admin/products")).response.status, 200);
  assert.equal(
    (await owner.request("/auth/mfa/verify", { code: totp })).response.status,
    401,
  );
  assert.equal(
    (await owner.request("/auth/mfa/setup", {})).data.enrolled,
    true,
  );
  advance(20 * 60000 + 1);
  assert.equal((await owner.request("/admin/products")).response.status, 403);
  assert.equal(
    (await owner.request("/auth/mfa/verify", { code: code(secret) })).response
      .status,
    200,
  );
  advance(7 * 86400000 + 1);
  assert.equal((await owner.request("/me")).data, null);
});

test("signed-in customers submit private feedback that only an MFA-verified owner can reply to", async (t) => {
  const { store, client, decrypt, code } = await setup(t),
    customer = client(),
    other = client(),
    owner = client();
  await customer.login("grower@example.test");
  const message = await customer.request("/community", {
    kind: "question",
    name: "Grower",
    body: "Can you advise on watering this plant?",
    public: false,
  });
  assert.equal(message.response.status, 201);
  await other.login("other@example.test");
  assert.equal((await other.request("/community/mine")).data.items.length, 0);
  assert.equal((await other.request("/community")).data.items.length, 0);
  await store.db.exec(
    "INSERT INTO users(id,email,role,created) VALUES('owner','owner@example.test','admin',$1)",
    [Date.now()],
  );
  await owner.login("owner@example.test");
  await owner.request("/auth/mfa/setup", {});
  const row = await store.db.one(
    "SELECT s.pending_totp FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE u.role='admin'",
  );
  await owner.request("/auth/mfa/verify", {
    code: code(decrypt(row.pending_totp)),
  });
  const list = await owner.request("/admin/community");
  assert.equal(list.data.items[0].id, message.data.id);
  const response = await owner.request(
    `/admin/community/${message.data.id}`,
    {
      version: message.data.version,
      status: "pending",
      reply: "Water only after the potting mix has dried.",
    },
    {},
    "PUT",
  );
  assert.equal(response.response.status, 200);
  assert.equal(
    (await customer.request("/community/mine")).data.items[0].body,
    message.data.body,
  );
  assert.equal(
    (await customer.request("/community/mine")).data.items[0].reply,
    response.data.reply,
  );
  assert.equal((await other.request("/community")).data.items.length, 0);
});

test("SMTP is wired through services and credentials alone do not enable payments", () => {
  const configured = services({
    SMTP_HOST: "smtp.example.test",
    MAIL_FROM: "nursery@example.test",
    PHONEPE_CLIENT_ID: "id",
    PHONEPE_CLIENT_SECRET: "secret",
    PHONEPE_CLIENT_VERSION: "1",
    PHONEPE_WEBHOOK_USERNAME: "user",
    PHONEPE_WEBHOOK_PASSWORD: "pass",
    CASHFREE_CLIENT_ID: "id",
    CASHFREE_CLIENT_SECRET: "secret",
  });
  assert(configured.mailer);
  assert.equal(configured.phonepeCheckoutEnabled, false);
  assert.equal(configured.cashfreeCheckoutEnabled, false);
});
