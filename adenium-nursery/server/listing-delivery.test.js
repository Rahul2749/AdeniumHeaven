import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { openStore, validateProduct, validateSettings } from "./store.js";
import { createApp } from "./app.js";
import { productNumbers } from "../src/commerce/productNumbers.js";

const plant = "arabicum-broad-caudex",
  bloom = "crimson-rose-double";
const pin = "440001";
async function setup(t) {
  const store = await openStore(":memory:", { preview: true });
  t.after(() => store.db.close());
  return store;
}
async function edit(store, id, values) {
  return store.updateProduct(
    id,
    { ...(await store.product(id)), ...values },
    "owner",
  );
}
async function noZones(store) {
  return store.updateSettings(
    { ...(await store.settings()), zones: [] },
    "owner",
  );
}

test("custom references persist separately from photos, normalize case and reject duplicates", async (t) => {
  const s = await setup(t);
  const original = await s.product(plant);
  const updated = await edit(s, plant, { reference: "  ah-27  " });
  assert.equal(updated.reference, "AH-27");
  assert.equal(updated.photoId, original.photoId);
  assert.equal(
    (await s.catalog()).find((p) => p.id === plant).reference,
    "AH-27",
  );
  await assert.rejects(edit(s, bloom, { reference: "aH-27" }), /already used/);
  assert.equal((await s.product(bloom)).reference, "AH-18");
  await assert.rejects(
    edit(s, plant, { reference: "bad / code" }),
    /Plant reference/,
  );
  const blank = await edit(s, plant, { reference: "" });
  assert.equal(
    blank.reference,
    "AH-27",
    "clearing must preserve an existing reference",
  );
  const legacy = { ...blank };
  delete legacy.reference;
  assert.equal(
    (await s.updateProduct(plant, legacy, "owner")).reference,
    "AH-27",
  );
  const created = await s.updateProduct(
    randomUUID(),
    { ...original, reference: "ah-28" },
    "owner",
  );
  assert.equal(created.reference, "AH-28");
});

test("concurrent listings cannot claim the same reference", async (t) => {
  const s = await setup(t);
  const result = await Promise.allSettled([
    edit(s, plant, { reference: "AH-99" }),
    edit(s, bloom, { reference: "ah-99" }),
  ]);
  assert.equal(result.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(result.filter((r) => r.status === "rejected").length, 1);
  assert.equal(
    (await s.catalog(true)).filter((p) => p.reference === "AH-99").length,
    1,
  );
});

test("delivery drafts distinguish blank, zero and exact paise and reject invalid charges", async (t) => {
  const s = await setup(t),
    p = await s.product(bloom);
  const draft = { price: "10", discount: "0", stock: "2" };
  for (const [text, expected] of [
    ["", null],
    ["  ", null],
    ["0", 0],
    ["70.29", 7029],
    [".50", 50],
    ["10000", 1000000],
  ]) {
    const numbers = productNumbers({ ...draft, deliveryCharge: text }, "batch");
    assert.equal(numbers.deliveryCharge, expected);
    assert.equal(
      validateProduct({ ...p, ...numbers }).deliveryCharge,
      expected,
    );
  }
  for (const value of ["-1", "1e2", "2.999", "10000.01", "no"]) {
    assert.throws(
      () => productNumbers({ ...draft, deliveryCharge: value }, "batch"),
      /delivery charge|Delivery charge/,
    );
  }
  for (const value of [-1, 1.5, "70", 1000001, Infinity]) {
    await assert.rejects(
      edit(s, bloom, { deliveryCharge: value }),
      /Delivery charge/,
    );
  }
  await edit(s, bloom, { deliveryCharge: 7029 });
  const oldClient = { ...(await s.product(bloom)), name: "Updated name" };
  delete oldClient.deliveryCharge;
  assert.equal(
    (await s.updateProduct(bloom, oldClient, "owner")).deliveryCharge,
    7029,
  );
});

test("checkout opens without zones but still requires dispatch and policies", async (t) => {
  const s = await setup(t);
  const settings = await noZones(s);
  assert.equal(settings.checkoutEnabled, true);
  assert.deepEqual(settings.zones, []);
  assert.throws(
    () => validateSettings({ ...settings, dispatch: "" }),
    /dispatch estimate/,
  );
  assert.throws(
    () =>
      validateSettings({
        ...settings,
        policies: { ...settings.policies, terms: "" },
      }),
    /all policies/,
  );
});

test("listing delivery charges apply once per listing and sum across the bag", async (t) => {
  const s = await setup(t);
  await noZones(s);
  await edit(s, plant, { deliveryCharge: 7000 });
  await edit(s, bloom, { deliveryCharge: 3000 });
  const items = [
    { id: plant, quantity: 1 },
    { id: bloom, quantity: 2, deliveryCharge: 0 },
  ];
  const q = await s.quote(items, pin);
  assert.equal(q.shipping, 10000);
  assert.equal(q.items.find((i) => i.id === bloom).deliveryCharge, 3000);
  assert.equal(q.total, q.subtotal + 10000);
  assert.equal(
    (await s.quote([{ id: bloom, quantity: 1 }], pin)).shipping,
    3000,
  );
  assert.equal(
    (await s.quote([{ id: bloom, quantity: 3 }], pin)).shipping,
    3000,
  );
});

test("legacy zone charge is counted once in mixed bags and configured PIN coverage is preserved", async (t) => {
  const s = await setup(t);
  await edit(s, bloom, { deliveryCharge: 7000 });
  const mixed = await s.quote(
    [
      { id: plant, quantity: 1 },
      { id: bloom, quantity: 2 },
    ],
    pin,
  );
  assert.equal(mixed.shipping, 15000 + 7000);
  assert.equal(
    (await s.quote([{ id: bloom, quantity: 2 }], pin)).shipping,
    7000,
  );
  await edit(s, bloom, { deliveryCharge: 0 });
  assert.equal((await s.quote([{ id: bloom, quantity: 2 }], pin)).shipping, 0);
  await s.updateSettings(
    {
      ...(await s.settings()),
      zones: [{ name: "Local", prefixes: [pin], fee: 15000 }],
    },
    "owner",
  );
  await assert.rejects(
    s.quote([{ id: bloom, quantity: 1 }], "110001"),
    /do not currently ship/,
  );
});

test("no zones and no listing fee means free delivery with a valid PIN", async (t) => {
  const s = await setup(t);
  await noZones(s);
  assert.equal(
    (await s.quote([{ id: bloom, quantity: 2 }], "110001")).shipping,
    0,
  );
  await edit(s, bloom, { deliveryCharge: null });
  assert.equal((await s.quote([{ id: bloom, quantity: 2 }], pin)).shipping, 0);
  for (const value of ["", "44000", "000000", "abc123"]) {
    await assert.rejects(
      s.quote([{ id: bloom, quantity: 1 }], value),
      /six-digit delivery PIN/,
    );
  }
});

test("changed delivery price invalidates stale checkout and reserved orders retain their reference and fee", async (t) => {
  const s = await setup(t);
  await noZones(s);
  await edit(s, bloom, { reference: "AH-40", deliveryCharge: 7000 });
  const items = [{ id: bloom, quantity: 2 }];
  const q = await s.quote(items, pin);
  const request = {
    items,
    quoteHash: q.quoteHash,
    requestKey: randomUUID(),
    token: randomUUID() + randomUUID(),
    address: {
      email: "buyer@example.test",
      name: "Buyer",
      mobile: "9876543210",
      address: "Test road",
      city: "Test",
      state: "Test",
      pin,
    },
  };
  await edit(s, bloom, { deliveryCharge: 9000 });
  await assert.rejects(s.reserve(request), /Prices or delivery changed/);
  assert.equal((await s.product(bloom)).stock, 8);
  const current = await s.quote(items, pin);
  const order = await s.reserve({ ...request, quoteHash: current.quoteHash });
  assert.equal(order.shipping, 9000);
  assert.equal(order.items[0].reference, "AH-40");
  assert.equal(order.items[0].deliveryCharge, 9000);
  await edit(s, bloom, { reference: "AH-41", deliveryCharge: 1000 });
  const saved = await s.order(order.id);
  assert.equal(saved.shipping, 9000);
  assert.equal(saved.items[0].reference, "AH-40");
  assert.equal(saved.items[0].deliveryCharge, 9000);
});

test("admin API persists custom reference and delivery charge through catalogue and quote", async (t) => {
  const store = await setup(t);
  const app = await createApp({ store, preview: true });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const login = await fetch(`${base}/preview/session`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://127.0.0.1:5173",
    },
    body: JSON.stringify({ role: "admin" }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const response = await fetch(`${base}/admin/products/${bloom}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://127.0.0.1:5173",
      Cookie: cookie,
    },
    body: JSON.stringify({
      ...(await store.product(bloom)),
      reference: "AH-50",
      deliveryCharge: 7000,
    }),
  });
  assert.equal(response.status, 200, await response.clone().text());
  const catalog = await (await fetch(`${base}/products`)).json();
  const saved = catalog.find((p) => p.id === bloom);
  assert.equal(saved.reference, "AH-50");
  assert.equal(saved.deliveryCharge, 7000);
  const quote = await fetch(`${base}/quote`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://127.0.0.1:5173",
    },
    body: JSON.stringify({ items: [{ id: bloom, quantity: 2 }], pin }),
  });
  assert.equal(quote.status, 200);
  assert.equal((await quote.json()).shipping, 7000);
});
