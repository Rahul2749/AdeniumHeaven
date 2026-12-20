import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { openStore } from "./store.js";

test("concurrent checkouts reserve the last plant once and rejected writes roll back", async (t) => {
  const s = await openStore(":memory:", { preview: true });
  t.after(() => s.db.close());
  const id = "arabicum-broad-caudex",
    items = [{ id, quantity: 1 }],
    address = {
      email: "grower@example.test",
      name: "Test Grower",
      mobile: "9876543210",
      address: "12 Nursery Lane",
      city: "Nagpur",
      state: "Maharashtra",
      pin: "440001",
    };
  const quote = await s.quote(items, address.pin);
  const attempt = () => ({
    items,
    address,
    quoteHash: quote.quoteHash,
    requestKey: randomUUID(),
    token: randomUUID() + randomUUID(),
  });
  const results = await Promise.allSettled([
    s.reserve(attempt()),
    s.reserve(attempt()),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(results.filter((r) => r.status === "rejected").length, 1);
  assert.equal((await s.product(id)).stock, 0);
  assert.equal((await s.adminOrders()).length, 1);
  await assert.rejects(
    () =>
      s.transaction(async () => {
        await s.db.exec(
          "INSERT INTO users(id,email,created) VALUES('rollback','rollback@example.test',$1)",
          [Date.now()],
        );
        await s.transaction(async () => {
          throw new Error("abort nested write");
        });
      }),
    /abort nested write/,
  );
  assert.equal(
    await s.db.one("SELECT id FROM users WHERE id='rollback'"),
    undefined,
  );
});

test("fresh PostgreSQL schema starts with closed checkout and retains owner edits", async (t) => {
  const s = await openStore(":memory:");
  t.after(() => s.db.close());
  const settings = await s.settings();
  assert.equal(settings.checkoutEnabled, false);
  assert.equal((await s.catalog()).length, 23);
  assert.equal((await s.adminOrders()).length, 0);
  const product = await s.product("crimson-rose-double");
  await s.updateProduct(
    product.id,
    { ...product, name: "Owner updated bloom" },
    "owner",
  );
  assert.equal((await s.product(product.id)).name, "Owner updated bloom");
});
