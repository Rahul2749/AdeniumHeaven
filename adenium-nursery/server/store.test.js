import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { openStore, validateAddress, validateSettings } from "./store.js";
import { createApp } from "./app.js";
const plant = "arabicum-broad-caudex",
  bloom = "crimson-rose-double";
const address = {
  email: "buyer@example.test",
  name: "Test Buyer",
  mobile: "9876543210",
  address: "12 Test Street",
  city: "Nagpur",
  state: "Maharashtra",
  pin: "440001",
};
async function setup(t, options = {}) {
  const store = await openStore(":memory:", {
    preview: true,
    ...options,
  });
  t.after(async () => await store.db.close());
  return store;
}
async function attempt(store, id = plant, overrides = {}) {
  const items = [
      {
        id,
        quantity: 1,
      },
    ],
    q = await store.quote(items, address.pin);
  return {
    items,
    address,
    requestKey: randomUUID(),
    token: randomUUID() + randomUUID(),
    quoteHash: q.quoteHash,
    termsAccepted: true,
    ...overrides,
  };
}
async function payment(store, o, id = "pay_test") {
  await store.db.exec("UPDATE orders SET gateway_id=$1 WHERE id=$2", [
    `rzp_${o.id}`,
    o.id,
  ]);
  return {
    id,
    order_id: `rzp_${o.id}`,
    amount: o.total,
    currency: "INR",
    status: "captured",
  };
}
test("production starts with enquiry-only photos and closed checkout", async (t) => {
  const s = await openStore(":memory:");
  t.after(async () => await s.db.close());
  assert.equal((await s.catalog()).length, 23);
  assert(
    (await s.catalog()).every((p) => p.type === "enquiry" && p.price === 0),
  );
  await assert.rejects(
    async () =>
      await s.quote(
        [
          {
            id: plant,
            quantity: 1,
          },
        ],
        address.pin,
      ),
    /not open/,
  );
  assert.equal(
    (await s.catalog()).filter((p) =>
      ["AH-02", "AH-09", "AH-12"].includes(p.reference),
    ).length,
    0,
  );
});
test("only one buyer can reserve the last specimen; failed second attempt has no side effects", async (t) => {
  const s = await setup(t),
    a = await attempt(s),
    second = await attempt(s);
  await s.reserve(a);
  await assert.rejects(
    async () => await s.reserve(second),
    /no longer available/,
  );
  assert.equal((await s.product(plant)).stock, 0);
  assert.equal((await s.adminOrders()).length, 1);
});
test("checkout retry returns the same order and reserves only once", async (t) => {
  const s = await setup(t),
    a = await attempt(s);
  const first = await s.reserve(a),
    second = await s.reserve(a);
  assert.equal(first.id, second.id);
  assert.equal((await s.product(plant)).stock, 0);
  await assert.rejects(
    async () =>
      await s.reserve({
        ...a,
        address: {
          ...address,
          city: "Mumbai",
        },
      }),
    /changed/,
  );
  await assert.rejects(
    async () =>
      await s.reserve({
        ...a,
        token: "another-secret-token-that-is-long-enough",
      }),
    /changed/,
  );
});
test("duplicate item IDs and changed totals cannot manipulate checkout", async (t) => {
  const s = await setup(t),
    a = await attempt(s);
  await assert.rejects(
    async () => await s.quote([...a.items, ...a.items], address.pin),
    /Invalid bag/,
  );
  await s.updateProduct(
    plant,
    {
      ...(await s.product(plant)),
      price: 250000,
    },
    "owner",
  );
  await assert.rejects(
    async () => await s.reserve(a),
    /Prices or delivery changed/,
  );
  assert.equal((await s.product(plant)).stock, 1);
});
test("expired reservation releases stock once, and a late captured payment can reacquire it", async (t) => {
  let now = 1000;
  const s = await setup(t, {
      clock: () => now,
    }),
    o = await s.reserve(await attempt(s)),
    p = await payment(s, o);
  now += 16 * 60 * 1000;
  await s.expire();
  await s.expire();
  assert.equal((await s.product(plant)).stock, 1);
  assert.equal((await s.order(o.id)).payment_status, "expired");
  await s.confirm(o.id, p);
  assert.equal((await s.order(o.id)).payment_status, "paid");
  assert.equal((await s.product(plant)).stock, 0);
});
test("late payment after another buyer reserves the plant is flagged for refund", async (t) => {
  let now = 1000;
  const s = await setup(t, {
      clock: () => now,
    }),
    first = await s.reserve(await attempt(s)),
    p = await payment(s, first);
  now += 16 * 60 * 1000;
  await s.expire();
  await s.reserve(await attempt(s));
  await s.confirm(first.id, p);
  assert.equal((await s.order(first.id)).payment_status, "refund_required");
  assert.equal((await s.product(plant)).stock, 0);
});
test("duplicate and out-of-order payment events cannot deduct stock twice or regress a refund", async (t) => {
  const s = await setup(t),
    o = await s.reserve(await attempt(s)),
    p = await payment(s, o);
  await s.confirm(o.id, p, "event_1");
  await s.confirm(o.id, p, "event_1");
  await s.confirm(o.id, p, "event_2");
  assert.equal((await s.product(plant)).stock, 0);
  assert.equal((await s.db.one("SELECT count(*) AS n FROM outbox", [])).n, 1);
  const r = await s.beginRefund(o.id, "owner");
  await s.finishRefund(o.id, {
    id: "refund_1",
    payment_id: p.id,
    amount: o.total,
    status: "processed",
  });
  await s.confirm(o.id, p, "event_3");
  assert.equal((await s.order(o.id)).payment_status, "refunded");
  assert.equal((await s.product(plant)).stock, 0);
  assert.equal(
    (await s.db.one("SELECT receipt FROM refunds WHERE order_id=$1", [o.id]))
      .receipt,
    r.refund.receipt,
  );
});
test("payment verification checks amount, currency, capture state and gateway order", async (t) => {
  const s = await setup(t),
    o = await s.reserve(await attempt(s)),
    p = await payment(s, o);
  for (const change of [
    {
      amount: 1,
    },
    {
      currency: "USD",
    },
    {
      status: "authorized",
    },
    {
      order_id: "different",
    },
  ])
    await assert.rejects(
      async () =>
        await s.confirm(o.id, {
          ...p,
          ...change,
        }),
      /not a matching/,
    );
  assert.equal((await s.order(o.id)).payment_status, "pending");
});
test("admin version conflicts and reserved exact-plant edits are rejected", async (t) => {
  const s = await setup(t),
    p = await s.product(plant);
  await s.reserve(await attempt(s));
  await assert.rejects(
    async () =>
      await s.updateProduct(
        plant,
        {
          ...p,
          stock: 1,
        },
        "owner",
      ),
    /another session/,
  );
  await assert.rejects(
    async () =>
      await s.updateProduct(
        plant,
        {
          ...(await s.product(plant)),
          stock: 1,
        },
        "owner",
      ),
    /currently reserved/,
  );
  assert.equal((await s.product(plant)).stock, 0);
});
test("order price snapshots survive later product discounts and fulfilment follows explicit transitions", async (t) => {
  const s = await setup(t),
    o = await s.reserve(await attempt(s, bloom)),
    p = await payment(s, o);
  await s.confirm(o.id, p);
  await s.updateProduct(
    bloom,
    {
      ...(await s.product(bloom)),
      discount: 50,
    },
    "owner",
  );
  assert.equal((await s.order(o.id)).items[0].unit, 65000);
  await assert.rejects(
    async () =>
      await s.fulfill(
        o.id,
        "shipped",
        {
          courier: "Test",
          number: "123",
        },
        "owner",
      ),
    /Invalid fulfilment/,
  );
  await s.fulfill(o.id, "packing", null, "owner");
  await assert.rejects(
    async () => await s.fulfill(o.id, "shipped", null, "owner"),
    /courier/,
  );
  await s.fulfill(
    o.id,
    "shipped",
    {
      courier: "Test",
      number: "123",
    },
    "owner",
  );
  assert.equal((await s.order(o.id)).tracking.number, "123");
});
test("delivery uses the most specific PIN rule and refuses unsupported locations", async (t) => {
  const s = await setup(t),
    settings = await s.settings();
  await s.updateSettings(
    {
      ...settings,
      zones: [
        {
          name: "region",
          prefixes: ["44"],
          fee: 15000,
        },
        {
          name: "local",
          prefixes: ["440001"],
          fee: 5000,
        },
      ],
    },
    "owner",
  );
  assert.equal(
    (
      await s.quote(
        [
          {
            id: plant,
            quantity: 1,
          },
        ],
        address.pin,
      )
    ).shipping,
    5000,
  );
  await assert.rejects(
    async () =>
      await s.quote(
        [
          {
            id: plant,
            quantity: 1,
          },
        ],
        "110001",
      ),
    /do not currently ship/,
  );
  assert.throws(
    () =>
      validateSettings({
        ...settings,
        policies: {
          ...settings.policies,
          returns: "",
        },
      }),
    /all policies/,
  );
});
test("API protects orders and admin writes, enforces origins, and supports preview checkout", async (t) => {
  const s = await setup(t),
    app = await createApp({
      store: s,
      preview: true,
      cashfreeCheckoutEnabled: true,
    }),
    server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`,
    origin = "http://127.0.0.1:5173";
  const request = (path, body, headers = {}) =>
    fetch(base + "/api" + path, {
      method: body ? "POST" : "GET",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  assert.equal((await request("/admin/products")).status, 403);
  assert.equal(
    (
      await request(
        "/preview/session",
        {
          role: "admin",
        },
        {
          Origin: "https://untrusted.test",
        },
      )
    ).status,
    403,
  );
  const a = await attempt(s),
    checkout = await request("/checkout", a),
    data = await checkout.json();
  assert.equal(checkout.status, 200);
  const recovered = await request("/checkout/recover", {
    requestKey: a.requestKey,
    token: a.token,
  });
  assert.equal((await recovered.json()).id, data.order.id);
  const stolen = await request("/checkout/recover", {
    requestKey: a.requestKey,
    token: "wrong",
  });
  assert.equal(await stolen.json(), null);
  assert.equal((await request(`/orders/${data.order.id}`)).status, 403);
  const headers = {
    "x-order-token": a.token,
  };
  assert.equal(
    (await request(`/orders/${data.order.id}`, null, headers)).status,
    200,
  );
  const paid = await request(
    `/orders/${data.order.id}/preview-payment`,
    {},
    headers,
  );
  assert.equal((await paid.json()).paymentStatus, "paid");
  const login = await request("/preview/session", {
      role: "admin",
    }),
    cookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal(
    (
      await request("/admin/products", null, {
        Cookie: cookie,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await request("/admin/orders", null, {
        Cookie: cookie,
      })
    ).status,
    200,
  );
});
test("unconfigured production API has no preview bypass and cannot collect payments", async (t) => {
  const s = await setup(t),
    app = await createApp({
      store: s,
    }),
    server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api`,
    headers = {
      Origin: "http://127.0.0.1:5173",
      "Content-Type": "application/json",
    };
  assert.equal(
    (
      await fetch(base + "/preview/session", {
        method: "POST",
        headers,
        body: "{}",
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await fetch(base + "/checkout", {
        method: "POST",
        headers,
        body: JSON.stringify(await attempt(s)),
      })
    ).status,
    503,
  );
  assert.equal((await fetch(base + "/admin/products")).status, 403);
});
test("verified customers are isolated and admin requests require MFA", async (t) => {
  const s = await setup(t),
    o = await s.reserve(await attempt(s)),
    p = await payment(s, o);
  await s.confirm(o.id, p);
  const token = (role, aal, email) =>
    `header.${Buffer.from(
      JSON.stringify({
        role,
        aal,
        email,
      }),
    ).toString("base64url")}.signature`;
  const auth = {
    ready: true,
    getUser: async (req) => {
      const jwt = req.get("Authorization")?.replace(/^Bearer /, "");
      if (!jwt) return null;
      const c = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url"));
      return {
        id: "verified-user",
        email: c.email,
        admin: c.role === "admin",
        aal: c.aal,
      };
    },
  };
  const server = (
    await createApp({
      store: s,
      auth,
    })
  ).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const get = (path, jwt) =>
    fetch(base + path, {
      headers: {
        Authorization: `Bearer ${jwt}`,
      },
    });
  const customer = token("customer", "aal1", "other@example.test"),
    owner = token("admin", "aal1", "owner@example.test"),
    mfa = token("admin", "aal2", "owner@example.test");
  assert.equal((await get(`/orders/${o.id}`, customer)).status, 403);
  assert.deepEqual(await (await get("/orders", customer)).json(), []);
  assert.equal((await get("/admin/products", owner)).status, 403);
  assert.equal((await get(`/orders/${o.id}`, owner)).status, 403);
  assert.equal((await get("/admin/products", mfa)).status, 200);
  assert.equal((await get(`/orders/${o.id}`, mfa)).status, 200);
  assert.equal(
    (
      await (
        await get("/orders", token("customer", "aal1", address.email))
      ).json()
    ).length,
    1,
  );
});
test("stale refund events never regress a processed refund", async (t) => {
  const s = await setup(t),
    o = await s.reserve(await attempt(s)),
    p = await payment(s, o);
  await s.confirm(o.id, p);
  await s.beginRefund(o.id, "owner");
  const r = {
    id: "refund_1",
    payment_id: p.id,
    amount: o.total,
    status: "processed",
  };
  await s.finishRefund(o.id, r);
  await s.finishRefund(o.id, {
    ...r,
    status: "failed",
  });
  await s.finishRefund(o.id, {
    ...r,
    status: "pending",
  });
  assert.equal((await s.order(o.id)).payment_status, "refunded");
  assert.equal((await s.product(plant)).stock, 0);
});

test("all seven checkout details reject missing and whitespace-only values", () => {
  for (const field of Object.keys(address)) {
    for (const value of [undefined, "", "   "]) {
      assert.throws(
        () => validateAddress({ ...address, [field]: value }),
        /Enter/,
      );
    }
  }
});

test("Cashfree setup rejection restores the last plant once, ambiguous errors retain a recoverable hold", async (t) => {
  const store = await setup(t);
  let status = 400;
  const app = await createApp({
    store,
    cashfreeCheckoutEnabled: true,
    providers: {
      cashfree: {
        create: async () => {
          throw Object.assign(new Error("setup failed"), {
            upstreamStatus: status,
          });
        },
      },
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const post = async (path, body) =>
    fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
      method: "POST",
      headers: {
        Origin: "http://127.0.0.1:5173",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  const first = await attempt(store);
  assert.equal((await post("checkout", first)).status, 422);
  const ended = await (await post("checkout/recover", first)).json();
  assert.equal(ended.paymentStatus, "expired");
  await store.rejectPaymentSetup(ended.id);
  assert.equal((await store.product(plant)).stock, 1);
  status = 503;
  const second = await attempt(store);
  assert.equal((await post("checkout", second)).status, 500);
  const pending = await (await post("checkout/recover", second)).json();
  assert.equal(pending.paymentStatus, "pending");
  assert.equal((await store.product(plant)).stock, 0);
});

test("an expired hold remains readable when Cashfree status lookup fails", async (t) => {
  let now = Date.now();
  const store = await setup(t, { clock: () => now });
  const request = await attempt(store);
  const order = await store.reserve(request);
  await store.db.exec(
    "INSERT INTO payment_attempts(order_id,provider,merchant_id,state) VALUES($1,'cashfree',$2,'creating')",
    [order.id, "ah_test"],
  );
  now = order.expires + 1;
  const app = await createApp({
    store,
    providers: {
      cashfree: {
        payment: async () => {
          throw new Error("Offline");
        },
      },
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api/orders/${order.id}`;
  const headers = {
    "x-order-token": request.token,
    Origin: "http://127.0.0.1:5173",
  };
  assert.equal(
    (await fetch(url + "/reconcile", { method: "POST", headers })).status,
    500,
  );
  assert.equal((await fetch(url)).status, 403);
  const saved = await (await fetch(url, { headers })).json();
  assert.equal(saved.paymentStatus, "expired");
  assert.equal(saved.id, order.id);
  assert.equal((await store.product(plant)).stock, 1);
});
