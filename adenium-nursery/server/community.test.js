import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { openStore } from "./store.js";
import { openCommunity } from "./community.js";
import { createApp } from "./app.js";
const customer = {
    id: "buyer",
    email: "buyer@example.test",
  },
  other = {
    id: "other",
    email: "other@example.test",
  };
const productId = "crimson-rose-double";
const review = {
  kind: "review",
  name: "Plant grower",
  body: "The plant arrived well and is growing happily.",
  rating: 5,
  productId,
  public: true,
};
async function setup(t) {
  const store = await openStore(":memory:", {
    preview: true,
  });
  t.after(async () => await store.db.close());
  return {
    store,
    community: await openCommunity(store),
  };
}
test("reviews require moderation, and published data excludes customer emails", async (t) => {
  const { community } = await setup(t),
    item = await community.submit(review, customer);
  assert.equal(item.status, "pending");
  assert.equal(
    (
      await community.list({
        productId,
      })
    ).items.length,
    0,
  );
  assert.equal((await community.summary(productId)).count, 0);
  const published = await community.moderate(
    item.id,
    {
      version: 1,
      status: "published",
      reply: "Thank you for sharing your experience.",
    },
    "owner",
  );
  const publicItem = (
    await community.list({
      productId,
    })
  ).items[0];
  assert.equal(publicItem.reply, published.reply);
  assert(!("email" in publicItem));
  assert(!("user_id" in publicItem));
  assert(!("version" in publicItem));
  assert.deepEqual(await community.summary(productId), {
    count: 1,
    average: 5,
  });
  await community.moderate(
    item.id,
    {
      version: published.version,
      status: "hidden",
      reply: published.reply,
    },
    "owner",
  );
  assert.equal((await community.summary(productId)).count, 0);
});
test("private questions and owner replies are only visible to the sender and admin", async (t) => {
  const { community } = await setup(t),
    item = await community.submit(
      {
        kind: "question",
        name: "A grower",
        body: "Can you help with my delivery question?",
        public: false,
      },
      customer,
    );
  await assert.rejects(
    async () =>
      await community.moderate(
        item.id,
        {
          version: 1,
          status: "published",
          reply: "Please contact us.",
        },
        "owner",
      ),
    /cannot be published/,
  );
  await community.moderate(
    item.id,
    {
      version: 1,
      status: "hidden",
      reply: "Your parcel will be prepared tomorrow.",
    },
    "owner",
  );
  assert.equal((await community.list()).items.length, 0);
  assert.equal(
    (
      await community.list({
        scope: "mine",
        user: other,
      })
    ).items.length,
    0,
  );
  assert.equal(
    (
      await community.list({
        scope: "mine",
        user: customer,
      })
    ).items[0].reply,
    "Your parcel will be prepared tomorrow.",
  );
  assert.equal(
    (
      await community.list({
        scope: "admin",
      })
    ).items.length,
    1,
  );
});
test("reviews cannot be duplicated, spoof verification, or accept invalid ratings", async (t) => {
  const { community } = await setup(t);
  for (const rating of [0, 6, 2.5, "5"])
    await assert.rejects(
      async () =>
        await community.submit(
          {
            ...review,
            rating,
          },
          customer,
        ),
      /1–5/,
    );
  await assert.rejects(
    async () =>
      await community.submit(
        {
          ...review,
          productId: "missing",
        },
        customer,
      ),
    /not found/,
  );
  await assert.rejects(
    async () =>
      await community.submit(
        {
          ...review,
          body: "short",
        },
        customer,
      ),
    /10–3000/,
  );
  const item = await community.submit(
    {
      ...review,
      verified: true,
      status: "published",
      reply: "Forged reply",
    },
    customer,
  );
  assert.equal(item.verified, false);
  assert.equal(item.status, "pending");
  assert.equal(item.reply, "");
  await assert.rejects(
    async () => await community.submit(review, customer),
    /already reviewed/,
  );
});
test("stale admin updates cannot overwrite a newer reply", async (t) => {
  const { community } = await setup(t),
    item = await community.submit(review, customer);
  await community.moderate(
    item.id,
    {
      version: 1,
      status: "published",
      reply: "First reply",
    },
    "owner",
  );
  await assert.rejects(
    async () =>
      await community.moderate(
        item.id,
        {
          version: 1,
          status: "hidden",
          reply: "Stale reply",
        },
        "owner",
      ),
    /changed/,
  );
  assert.equal(
    (
      await community.list({
        productId,
      })
    ).items[0].reply,
    "First reply",
  );
});
test("public questions, review averages and product threads stay separate", async (t) => {
  const { community } = await setup(t);
  for (const [index, input] of [
    review,
    {
      ...review,
      kind: "question",
      rating: null,
    },
    {
      kind: "feedback",
      name: "Another grower",
      body: "Thank you for the helpful nursery advice.",
      public: true,
    },
  ].entries()) {
    const item = await community.submit(input, {
      id: `user${index}`,
      email: `user${index}@example.test`,
    });
    await community.moderate(
      item.id,
      {
        version: 1,
        status: "published",
        reply: "",
      },
      "owner",
    );
  }
  assert.equal(
    (
      await community.list({
        productId,
      })
    ).items.length,
    2,
  );
  assert.equal((await community.summary(productId)).count, 1);
  assert.equal((await community.list()).items.length, 1);
});
test("public threads paginate without dropping or repeating messages", async (t) => {
  const { community } = await setup(t);
  for (let i = 0; i < 25; i++) {
    const item = await community.submit(
      {
        kind: "question",
        name: "Test grower",
        body: `Nursery question number ${i} about growing Adeniums.`,
        public: true,
      },
      {
        id: `u${i}`,
        email: `u${i}@example.test`,
      },
    );
    await community.moderate(
      item.id,
      {
        version: 1,
        status: "published",
        reply: "",
      },
      "owner",
    );
  }
  const first = await community.list(),
    second = await community.list({
      before: first.next,
    });
  assert.equal(first.items.length, 20);
  assert.equal(second.items.length, 5);
  assert.equal(second.next, null);
  assert.equal(
    new Set([...first.items, ...second.items].map((i) => i.id)).size,
    25,
  );
});
test("community API requires customer login and owner authentication for replies", async (t) => {
  const { store } = await setup(t),
    server = (
      await createApp({
        store,
        preview: true,
      })
    ).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const send = (path, body, cookie, method = "POST") =>
    fetch(base + path, {
      method,
      headers: {
        Origin: "http://127.0.0.1:5173",
        "Content-Type": "application/json",
        ...(cookie
          ? {
              Cookie: cookie,
            }
          : {}),
      },
      body: JSON.stringify(body),
    });
  const login = async (role) =>
    (
      await send("/preview/session", {
        role,
      })
    ).headers
      .get("set-cookie")
      .split(";")[0];
  assert.equal((await send("/community", review)).status, 401);
  const userCookie = await login("customer"),
    adminCookie = await login("admin");
  const response = await send("/community", review, userCookie),
    item = await response.json();
  assert.equal(response.status, 201);
  const update = {
    version: item.version,
    status: "published",
    reply: "Thank you for your review.",
  };
  assert.equal(
    (await send(`/admin/community/${item.id}`, update, userCookie, "PUT"))
      .status,
    403,
  );
  assert.equal(
    (await send(`/admin/community/${item.id}`, update, adminCookie, "PUT"))
      .status,
    200,
  );
  const publicData = await (
    await fetch(`${base}/community?productId=${productId}`)
  ).json();
  assert.equal(publicData.items[0].reply, update.reply);
  assert.equal(publicData.items[0].email, undefined);
  const privateData = await (
    await fetch(base + "/community/mine?productId=" + productId, {
      headers: {
        Cookie: userCookie,
      },
    })
  ).json();
  assert.equal(privateData.items[0].email, "plantlover@example.test");
});
