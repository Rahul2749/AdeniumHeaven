import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { once } from "node:events";
import sharp from "sharp";
import {
  createPayments,
  verifyCashfree,
  verifyPhonePe,
  checkoutRedirect,
} from "./payments.js";
import { createStorage } from "./storage.js";
import { openStore } from "./store.js";
import { createApp, services } from "./app.js";
const env = {
  PAYMENT_MODE: "sandbox",
  APP_ORIGIN: "https://shop.example.test",
  PHONEPE_CLIENT_ID: "test_id",
  PHONEPE_CLIENT_SECRET: "test_secret",
  PHONEPE_CLIENT_VERSION: "1",
  PHONEPE_WEBHOOK_USERNAME: "test_user",
  PHONEPE_WEBHOOK_PASSWORD: "test_password",
  CASHFREE_CLIENT_ID: "test_cashfree",
  CASHFREE_CLIENT_SECRET: "cashfree_secret",
};
const order = {
  id: randomUUID(),
  total: 231050,
  expires: Date.now() + 900000,
  gateway_id: "ah_order",
  email: "test@example.test",
  address: {
    name: "Test Grower",
    mobile: "9876543210",
  },
  payment_id: "cashfree:123",
};
const json = (data) => ({
  ok: true,
  status: 200,
  json: async () => data,
});
const missing = {
  ok: false,
  status: 404,
};
test("payment providers are disabled without complete credentials and default to sandbox", () => {
  assert.deepEqual(createPayments({}), {});
  assert.deepEqual(Object.keys(createPayments(env)).sort(), [
    "cashfree",
    "phonepe",
  ]);
  assert.equal(createPayments(env).phonepe.mode, "sandbox");
  assert.throws(
    () =>
      createPayments({
        PAYMENT_MODE: "prod",
      }),
    /PAYMENT_MODE/,
  );
});
test("PhonePe checkout is opt-in while its configured services stay available", () => {
  assert.equal(services(env).phonepeCheckoutEnabled, false);
  assert(services(env).providers.phonepe);
  assert.equal(
    services({
      ...env,
      PHONEPE_CHECKOUT_ENABLED: "false",
    }).phonepeCheckoutEnabled,
    false,
  );
  assert.equal(
    services({
      ...env,
      PHONEPE_CHECKOUT_ENABLED: "true",
    }).phonepeCheckoutEnabled,
    true,
  );
});
test("disabled PhonePe is advertised but blocked before reserving inventory, including saved sessions", async (t) => {
  const store = await openStore(":memory:", {
    preview: true,
  });
  t.after(async () => await store.db.close());
  const app = await createApp({
      store,
      preview: true,
      cashfreeCheckoutEnabled: true,
    }),
    server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const config = await (await fetch(`${base}/config`)).json();
  assert.deepEqual(config.paymentProviders, [
    {
      id: "phonepe",
      name: "PhonePe",
      enabled: false,
    },
    {
      id: "cashfree",
      name: "Cashfree",
      enabled: true,
    },
  ]);
  assert.equal(config.paymentsReady, true);
  const post = (path, body, token) =>
    fetch(base + path, {
      method: "POST",
      headers: {
        Origin: "http://127.0.0.1:5173",
        "Content-Type": "application/json",
        ...(token
          ? {
              "x-order-token": token,
            }
          : {}),
      },
      body: JSON.stringify(body),
    });
  const blocked = await post("/checkout", {
    provider: "phonepe",
  });
  assert.equal(blocked.status, 503);
  assert.match(
    (await blocked.json()).error,
    /PhonePe is currently unavailable/,
  );
  assert.equal((await store.adminOrders()).length, 0);
  const items = [
      {
        id: "arabicum-broad-caudex",
        quantity: 1,
      },
    ],
    address = {
      email: "test@example.test",
      name: "Test Customer",
      mobile: "9876543210",
      address: "Test street",
      city: "Nagpur",
      state: "Maharashtra",
      pin: "440001",
    },
    token = randomUUID() + randomUUID(),
    order = await store.reserve({
      items,
      address,
      token,
      requestKey: randomUUID(),
      quoteHash: (await store.quote(items, address.pin)).quoteHash,
      origin: "http://127.0.0.1:5173",
    });
  await store.db.exec(
    "INSERT INTO payment_attempts(order_id,provider,merchant_id,state,checkout) VALUES($1, 'phonepe', $2, 'ready', $3)",
    [
      order.id,
      "saved_phonepe_order",
      JSON.stringify({
        provider: "phonepe",
        preview: true,
      }),
    ],
  );
  assert.equal(
    (await post(`/orders/${order.id}/payment-session`, {}, token)).status,
    503,
  );
  assert.equal(
    (await post(`/orders/${order.id}/reconcile`, {}, token)).status,
    200,
  );
});
test("configured but disabled PhonePe alone does not make checkout ready", async (t) => {
  const store = await openStore(":memory:", {
    preview: true,
  });
  t.after(async () => await store.db.close());
  const server = (
    await createApp({
      store,
      providers: {
        phonepe: {},
      },
    })
  ).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const config = await (
    await fetch(`http://127.0.0.1:${server.address().port}/api/config`)
  ).json();
  assert.equal(config.paymentsReady, false);
  assert.equal(config.paymentProviders[0].enabled, false);
});
test("Cashfree signatures cover the timestamp and exact raw bytes", () => {
  const raw = Buffer.from('{"amount":2310.50}'),
    timestamp = "1790000000000",
    secret = "test_key";
  const signature = createHmac("sha256", secret)
    .update(timestamp)
    .update(raw)
    .digest("base64");
  assert(
    verifyCashfree(
      raw,
      {
        "x-webhook-timestamp": timestamp,
        "x-webhook-signature": signature,
      },
      secret,
    ),
  );
  assert(
    !verifyCashfree(
      Buffer.from('{"amount":2310.5}'),
      {
        "x-webhook-timestamp": timestamp,
        "x-webhook-signature": signature,
      },
      secret,
    ),
  );
  assert(
    !verifyCashfree(
      raw,
      {
        "x-webhook-timestamp": "1",
        "x-webhook-signature": signature,
      },
      secret,
    ),
  );
  assert(
    !verifyCashfree(
      raw,
      {
        "x-webhook-timestamp": timestamp,
        "x-webhook-signature": signature,
      },
      "",
    ),
  );
});
test("PhonePe SHA webhook authentication and checkout URLs fail closed", () => {
  const signature = createHash("sha256").update("user:pass").digest("hex");
  assert(
    verifyPhonePe(
      {
        authorization: signature,
      },
      "user",
      "pass",
    ),
  );
  assert(
    !verifyPhonePe(
      {
        authorization: signature,
      },
      "user",
      "wrong",
    ),
  );
  for (const url of [
    "https://phonepe.com.evil.test/x",
    "http://mercury.phonepe.com/x",
    "javascript:alert(1)",
  ])
    assert.throws(() => checkoutRedirect(url));
  assert.equal(
    checkoutRedirect("https://mercury.phonepe.com/transact/test"),
    "https://mercury.phonepe.com/transact/test",
  );
});
test("PhonePe caches OAuth, creates standard checkout and verifies the server status", async () => {
  let tokens = 0,
    amount = order.total,
    requestBody;
  const provider = createPayments(env, async (url, options) => {
    if (url.endsWith("/oauth/token")) {
      tokens++;
      assert.equal(
        new URLSearchParams(options.body).get("client_version"),
        "1",
      );
      return json({
        access_token: "test_token",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      });
    }
    assert.equal(options.headers.Authorization, "O-Bearer test_token");
    if (url.endsWith("/checkout/v2/pay")) {
      requestBody = JSON.parse(options.body);
      return json({
        redirectUrl: "https://mercury.phonepe.com/transact/test",
      });
    }
    return json({
      state: "COMPLETED",
      amount,
      paymentDetails: [
        {
          state: "COMPLETED",
          amount,
          transactionId: "transaction1",
        },
      ],
    });
  }).phonepe;
  assert.equal(
    (await provider.create(order, order.gateway_id)).provider,
    "phonepe",
  );
  assert.equal(requestBody.amount, order.total);
  assert.equal(requestBody.merchantOrderId, order.gateway_id);
  assert(
    requestBody.paymentFlow.merchantUrls.redirectUrl.endsWith(
      `/#/order/${order.id}`,
    ),
  );
  const paid = await provider.payment(order);
  assert.equal(paid.amount, 231050);
  assert.equal(paid.id, "phonepe:transaction1");
  assert.equal(tokens, 1);
  amount = 1;
  await assert.rejects(() => provider.payment(order), /amount does not match/);
});
test("Cashfree uses rupees, stable idempotency and a hosted payment session", async () => {
  const requests = [];
  let amount = 2310.5;
  const provider = createPayments(env, async (url, options) => {
    requests.push({
      url,
      ...options,
    });
    if (options.method === "POST")
      return json({
        payment_session_id: "session_test",
      });
    if (url.endsWith("/payments"))
      return json([
        {
          payment_status: "SUCCESS",
          payment_currency: "INR",
          payment_amount: amount,
          cf_payment_id: "123",
        },
      ]);
    return json({
      order_id: order.gateway_id,
      order_status: "PAID",
      order_currency: "INR",
      order_amount: amount,
      payment_session_id: "session_test",
    });
  }).cashfree;
  const result = await provider.create(order, order.gateway_id);
  assert.equal(result.sessionId, "session_test");
  assert.equal(result.mode, "sandbox");
  const payload = JSON.parse(requests[0].body);
  assert.equal(payload.order_amount, 2310.5);
  const redirect = new URL(payload.order_meta.return_url);
  assert.equal(redirect.hash, "");
  assert.equal(redirect.searchParams.get("payment_return"), order.id);
  assert.match(payload.order_expiry_time, /T\d{2}:\d{2}:\d{2}\+05:30$/);
  assert.equal(
    Date.parse(payload.order_expiry_time),
    Math.floor(order.expires / 1000) * 1000,
  );
  assert.equal(requests[0].headers["x-idempotency-key"], order.id);
  assert.equal((await provider.payment(order)).amount, 231050);
  amount = 1;
  await assert.rejects(() => provider.payment(order), /does not match/);
});
test("Cashfree refund retries reuse merchant refund identity", async () => {
  let created = 0,
    payload,
    refund;
  const record = {
    receipt: randomUUID(),
  };
  const provider = createPayments(env, async (url, options) => {
    if (options.method === "GET") return refund ? json(refund) : missing;
    created++;
    payload = JSON.parse(options.body);
    assert.equal(options.headers["x-idempotency-key"], record.receipt);
    refund = {
      order_id: order.gateway_id,
      refund_id: record.receipt,
      refund_currency: "INR",
      refund_amount: 2310.5,
      refund_status: "SUCCESS",
    };
    return json(refund);
  }).cashfree;
  assert.equal((await provider.refund(order, record)).status, "processed");
  await provider.refund(order, record);
  assert.equal(created, 1);
  assert.equal(payload.refund_amount, 2310.5);
});
test("PhonePe refunds use paise and retain a stable refund ID", async () => {
  const record = {
    receipt: randomUUID(),
  };
  let created = 0,
    refunded = false;
  const provider = createPayments(env, async (url, options) => {
    if (url.endsWith("/oauth/token"))
      return json({
        access_token: "test",
        expires_at: Date.now() / 1000 + 3600,
      });
    if (url.endsWith("/status"))
      return refunded
        ? json({
            originalMerchantOrderId: order.gateway_id,
            amount: order.total,
            state: "COMPLETED",
          })
        : missing;
    const body = JSON.parse(options.body);
    assert.equal(body.merchantRefundId, record.receipt);
    assert.equal(body.amount, order.total);
    created++;
    refunded = true;
    return json({
      refundId: "refund_gateway",
      amount: order.total,
      state: "PENDING",
    });
  }).phonepe;
  const first = await provider.refund(order, record),
    second = await provider.refund(order, record);
  assert.equal(first.status, "pending");
  assert.equal(second.status, "processed");
  assert.equal(first.id, second.id);
  assert.equal(created, 1);
});
test("Tigris validates photographs and writes three WebP sizes without cropping", async () => {
  const commands = [],
    client = {
      send: async (command) => {
        commands.push(command);
        return {};
      },
    };
  const storage = createStorage(
    {
      TIGRIS_BUCKET: "test_bucket",
      TIGRIS_ACCESS_KEY_ID: "test_key",
      TIGRIS_SECRET_ACCESS_KEY: "test_secret",
    },
    client,
  );
  const source = await sharp({
    create: {
      width: 600,
      height: 800,
      channels: 3,
      background: "#587645",
    },
  })
    .png()
    .toBuffer();
  const photo = await storage.upload(source, "photo_test");
  assert.equal(commands.length, 3);
  assert.equal(photo.src, "/api/media/photo_test/1440");
  for (const command of commands) {
    assert.equal(command.input.Bucket, "test_bucket");
    assert.equal(command.input.ContentType, "image/webp");
    const image = await sharp(command.input.Body).metadata();
    assert.equal(image.height / image.width, 4 / 3);
  }
  await assert.rejects(
    () => storage.upload(Buffer.from("<svg></svg>")),
    /supported photograph|still JPEG/,
  );
  await assert.rejects(
    () => storage.upload(Buffer.alloc(10 * 1024 * 1024 + 1)),
    /10 MB/,
  );
  assert.equal(createStorage({}), null);
});
test("both provider routes lock an order to one provider, verify asynchronously and refund once", async (t) => {
  const store = await openStore(":memory:", {
    preview: true,
  });
  t.after(async () => await store.db.close());
  let creates = 0,
    paid = false,
    refunds = 0;
  const provider = {
    name: "Cashfree",
    mode: "sandbox",
    create: async (order) => {
      assert.ok(order.expires > Date.now() + 15 * 60 * 1000);
      creates++;
      return {
        provider: "cashfree",
        sessionId: "session",
        mode: "sandbox",
      };
    },
    recover: async () => null,
    payment: async (o) =>
      paid
        ? {
            id: "cashfree:paid1",
            order_id: o.gateway_id,
            amount: o.total,
            currency: "INR",
            status: "captured",
          }
        : null,
    verifyWebhook: (raw, headers) =>
      headers["x-test-signature"] === "test_valid",
    eventOrder: (e) => e.id,
    refund: async (o, r) => {
      refunds++;
      return {
        id: `cashfree:${r.receipt}`,
        payment_id: o.payment_id,
        amount: o.total,
        status: "processed",
      };
    },
  };
  const app = await createApp({
      store,
      providers: {
        cashfree: provider,
        phonepe: provider,
      },
      phonepeCheckoutEnabled: true,
      cashfreeCheckoutEnabled: true,
      auth: {
        ready: true,
        getUser: async (req) =>
          req.get("Authorization")
            ? {
                id: "owner",
                email: "owner@example.test",
                admin: true,
                aal: "aal2",
              }
            : null,
      },
    }),
    server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api`,
    headers = {
      Origin: "http://127.0.0.1:5173",
      "Content-Type": "application/json",
    };
  const post = (path, body, extra = {}) =>
    fetch(base + path, {
      method: "POST",
      headers: {
        ...headers,
        ...extra,
      },
      body: JSON.stringify(body),
    });
  const items = [
      {
        id: "arabicum-broad-caudex",
        quantity: 1,
      },
    ],
    address = {
      email: "test@example.test",
      name: "Test Customer",
      mobile: "9876543210",
      address: "Test street",
      city: "Nagpur",
      state: "Maharashtra",
      pin: "440001",
    };
  const a = {
    items,
    address,
    provider: "cashfree",
    requestKey: randomUUID(),
    token: randomUUID() + randomUUID(),
    termsAccepted: true,
    quoteHash: (await store.quote(items, address.pin)).quoteHash,
  };
  const response = await post("/checkout", a),
    data = await response.json();
  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-security-policy"),
    /(?:^|;)form-action 'self' https:\/\/sandbox\.cashfree\.com(?:;|$)/,
  );
  assert.equal(data.checkout.provider, "cashfree");
  assert.equal((await post("/checkout", a)).status, 200);
  assert.equal(creates, 1);
  assert.equal(
    (
      await post("/checkout", {
        ...a,
        provider: "phonepe",
      })
    ).status,
    409,
  );
  assert.equal(
    (await post(`/orders/${data.order.id}/reconcile`, {})).status,
    403,
  );
  paid = true;
  assert.equal(
    (
      await post("/webhooks/cashfree", {
        id: (await store.order(data.order.id)).gateway_id,
      })
    ).status,
    401,
  );
  const event = {
    id: (await store.order(data.order.id)).gateway_id,
  };
  for (let i = 0; i < 2; i++)
    assert.equal(
      (
        await post("/webhooks/cashfree", event, {
          "x-test-signature": "test_valid",
        })
      ).status,
      200,
    );
  assert.equal((await store.order(data.order.id)).payment_status, "pending");
  await app.locals.flushPayments();
  assert.equal((await store.order(data.order.id)).payment_status, "paid");
  assert.equal((await store.product(items[0].id)).stock, 0);
  assert.equal(
    (await store.db.one("SELECT count(*) AS n FROM payment_webhook_jobs", []))
      .n,
    1,
  );
  const confirmation = await post(
    `/orders/${data.order.id}/reconcile`,
    {},
    {
      "x-order-token": a.token,
    },
  );
  assert.equal((await confirmation.json()).paymentProvider, "cashfree");
  const token = `header.${Buffer.from(
    JSON.stringify({
      aal: "aal2",
    }),
  ).toString("base64url")}.signature`;
  assert.equal(
    (
      await post(
        `/admin/orders/${data.order.id}/refund`,
        {
          confirm: "REFUND",
        },
        {
          Authorization: `Bearer ${token}`,
        },
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await post(
        `/admin/orders/${data.order.id}/refund`,
        {
          confirm: "REFUND",
        },
        {
          Authorization: `Bearer ${token}`,
        },
      )
    ).status,
    409,
  );
  assert.equal(refunds, 1);
  assert.equal((await store.order(data.order.id)).payment_status, "refunded");
  assert.equal((await store.product(items[0].id)).stock, 0);
});
