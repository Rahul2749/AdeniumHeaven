import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { StoreError } from "./store.js";

const equal = (a, b) =>
  typeof a === "string" &&
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
export function verifyCashfree(raw, headers, secret) {
  const timestamp = headers["x-webhook-timestamp"],
    signature = headers["x-webhook-signature"];
  return Boolean(
    secret &&
    typeof timestamp === "string" &&
    /^\d{10,16}$/.test(timestamp) &&
    equal(
      signature,
      createHmac("sha256", secret)
        .update(timestamp)
        .update(raw)
        .digest("base64"),
    ),
  );
}
export function verifyPhonePe(headers, username, password) {
  // Configure SHA authentication in the PhonePe dashboard. Re-fetch all payment
  // and refund state server-side; callback content never directly confirms an order.
  return Boolean(
    username &&
    password &&
    equal(
      headers.authorization,
      createHash("sha256").update(`${username}:${password}`).digest("hex"),
    ),
  );
}
export function checkoutRedirect(value) {
  const u = new URL(value);
  if (
    u.protocol !== "https:" ||
    !(u.hostname === "phonepe.com" || u.hostname.endsWith(".phonepe.com"))
  )
    throw new StoreError("PhonePe returned an invalid checkout address.", 502);
  return u.href;
}
async function request(fetcher, url, options = {}) {
  let response;
  try {
    response = await fetcher(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
  } catch (error) {
    console.error(
      "Payment gateway request failed",
      options.method,
      error.cause?.code || error.name,
    );
    throw new StoreError(
      "Payment service could not be reached. Your order is saved; check its status before retrying.",
      502,
    );
  }
  if (!response.ok) {
    const e = new StoreError(
      "Payment service could not complete this request. Check the saved order before retrying.",
      502,
    );
    e.upstreamStatus = response.status;
    // Log only machine codes and known field names. Messages may contain customer data.
    if (url.endsWith("/pg/orders") && options.method === "POST") {
      const details = await response.json().catch(() => null);
      const code = details?.code;
      const field = String(details?.message || "").match(
        /\b(?:order_meta|customer_details|return_url|notify_url|customer_id|customer_name|customer_email|customer_phone|order_expiry_time|order_amount|order_currency|order_id|x-idempotency-key)\b/g,
      );
      console.error(
        "Cashfree create order",
        response.status,
        typeof code === "string" && /^[a-z_]{2,64}$/i.test(code)
          ? code
          : "unknown",
        field?.join(",") || "unspecified",
      );
    }
    console.error(
      "Payment gateway HTTP error",
      options.method,
      response.status,
    );
    throw e;
  }
  return response.json();
}
const refundStatus = (state) =>
  ["COMPLETED", "SUCCESS"].includes(state)
    ? "processed"
    : ["FAILED", "CANCELLED", "REJECTED"].includes(state)
      ? "failed"
      : "pending";
const cashfreePaise = (value) => Math.round(Number(value) * 100);
function cashfreeExpiry(expires) {
  // Express the stock deadline in IST using Cashfree's explicit offset format.
  const offsetMs = 330 * 60 * 1000;
  return new Date(Number(expires) + offsetMs)
    .toISOString()
    .replace(/\.\d{3}Z$/, "+05:30");
}

export function createPayments(env = process.env, fetcher = fetch) {
  const mode = env.PAYMENT_MODE || "sandbox";
  if (!["sandbox", "production"].includes(mode))
    throw new Error("PAYMENT_MODE must be sandbox or production.");
  const origin = env.APP_ORIGIN || "http://127.0.0.1:5173";
  const providers = {};
  if (
    env.PHONEPE_CLIENT_ID &&
    env.PHONEPE_CLIENT_SECRET &&
    env.PHONEPE_CLIENT_VERSION &&
    env.PHONEPE_WEBHOOK_USERNAME &&
    env.PHONEPE_WEBHOOK_PASSWORD
  ) {
    const base =
      mode === "production"
        ? "https://api.phonepe.com/apis/pg"
        : "https://api-preprod.phonepe.com/apis/pg-sandbox";
    let token = null,
      tokenRequest;
    const authorization = async () => {
      if (token && token.expires_at * 1000 > Date.now() + 60000)
        return token.access_token;
      if (!tokenRequest)
        tokenRequest = request(
          fetcher,
          mode === "production"
            ? "https://api.phonepe.com/apis/identity-manager/v1/oauth/token"
            : `${base}/v1/oauth/token`,
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              client_id: env.PHONEPE_CLIENT_ID,
              client_secret: env.PHONEPE_CLIENT_SECRET,
              client_version: env.PHONEPE_CLIENT_VERSION,
              grant_type: "client_credentials",
            }).toString(),
          },
        )
          .then((result) => {
            if (!result.access_token || !Number.isFinite(result.expires_at))
              throw new StoreError("PhonePe authorization failed.", 502);
            token = result;
            return result.access_token;
          })
          .finally(() => {
            tokenRequest = null;
          });
      return tokenRequest;
    };
    const call = async (path, body) =>
      request(fetcher, base + path, {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: `O-Bearer ${await authorization()}`,
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    providers.phonepe = {
      name: "PhonePe",
      mode,
      verifyWebhook: (raw, headers) =>
        verifyPhonePe(
          headers,
          env.PHONEPE_WEBHOOK_USERNAME,
          env.PHONEPE_WEBHOOK_PASSWORD,
        ),
      eventOrder: (event) =>
        event.payload?.merchantOrderId ||
        event.payload?.originalMerchantOrderId,
      async create(o, id) {
        const result = await call("/checkout/v2/pay", {
          merchantOrderId: id,
          amount: o.total,
          expireAfter: Math.max(
            300,
            Math.min(900, Math.floor((o.expires - Date.now()) / 1000)),
          ),
          paymentFlow: {
            type: "PG_CHECKOUT",
            merchantUrls: { redirectUrl: `${origin}/#/order/${o.id}` },
          },
          disablePaymentRetry: true,
        });
        return {
          provider: "phonepe",
          redirectUrl: checkoutRedirect(result.redirectUrl),
        };
      },
      async recover() {
        return null;
      },
      async payment(o) {
        const result = await call(
          `/checkout/v2/order/${encodeURIComponent(o.gateway_id)}/status?details=true`,
        );
        if (result.state !== "COMPLETED") return null;
        const successful = result.paymentDetails?.find(
          (p) => p.state === "COMPLETED" && p.amount === o.total,
        );
        if (!successful?.transactionId || result.amount !== o.total)
          throw new StoreError(
            "PhonePe payment amount does not match this order.",
            409,
          );
        return {
          id: `phonepe:${successful.transactionId}`,
          order_id: o.gateway_id,
          currency: "INR",
          amount: result.amount,
          status: "captured",
        };
      },
      async refund(o, record) {
        let result;
        try {
          result = await call(`/payments/v2/refund/${record.receipt}/status`);
        } catch (e) {
          if (e.upstreamStatus !== 404) throw e;
          result = await call("/payments/v2/refund", {
            merchantRefundId: record.receipt,
            originalMerchantOrderId: o.gateway_id,
            amount: o.total,
          });
        }
        if (
          result.originalMerchantOrderId &&
          result.originalMerchantOrderId !== o.gateway_id
        )
          throw new StoreError("Refund belongs to a different order.", 409);
        if (result.amount !== o.total)
          throw new StoreError("PhonePe refund amount does not match.", 409);
        return {
          id: `phonepe:${record.receipt}`,
          payment_id: o.payment_id,
          amount: result.amount,
          status: refundStatus(result.state),
        };
      },
    };
  }
  if (env.CASHFREE_CLIENT_ID && env.CASHFREE_CLIENT_SECRET) {
    const base =
      mode === "production"
        ? "https://api.cashfree.com/pg"
        : "https://sandbox.cashfree.com/pg";
    const call = (path, body, idempotency) =>
      request(fetcher, base + path, {
        method: body ? "POST" : "GET",
        headers: {
          "x-client-id": env.CASHFREE_CLIENT_ID,
          "x-client-secret": env.CASHFREE_CLIENT_SECRET,
          "x-api-version": "2025-01-01",
          "Content-Type": "application/json",
          ...(idempotency ? { "x-idempotency-key": idempotency } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    const checkout = (result) => {
      if (!result.payment_session_id)
        throw new StoreError("Cashfree checkout is unavailable.", 502);
      return {
        provider: "cashfree",
        sessionId: result.payment_session_id,
        mode,
      };
    };
    providers.cashfree = {
      name: "Cashfree",
      mode,
      verifyWebhook: (raw, headers) =>
        verifyCashfree(raw, headers, env.CASHFREE_CLIENT_SECRET),
      eventOrder: (event) =>
        event.data?.order?.order_id || event.data?.refund?.order_id,
      async create(o, id) {
        return checkout(
          await call(
            "/orders",
            {
              order_id: id,
              order_amount: o.total / 100,
              order_currency: "INR",
              order_expiry_time: cashfreeExpiry(o.expires),
              customer_details: {
                customer_id: `ah_${o.id.replaceAll("-", "")}`,
                customer_name: o.address.name,
                customer_email: o.email,
                customer_phone: o.address.mobile,
              },
              order_meta: {
                return_url: `${origin}/?payment_return=${o.id}`,
                notify_url: `${origin}/api/webhooks/cashfree`,
              },
            },
            o.id,
          ),
        );
      },
      async recover(o) {
        return checkout(await call(`/orders/${o.gateway_id}`));
      },
      async payment(o) {
        const order = await call(`/orders/${o.gateway_id}`);
        if (
          order.order_id !== o.gateway_id ||
          order.order_currency !== "INR" ||
          cashfreePaise(order.order_amount) !== o.total
        )
          throw new StoreError("Cashfree order does not match.", 409);
        if (order.order_status !== "PAID") return null;
        const payments = await call(`/orders/${o.gateway_id}/payments`),
          paid = payments.find(
            (p) =>
              p.payment_status === "SUCCESS" &&
              p.payment_currency === "INR" &&
              cashfreePaise(p.payment_amount) === o.total,
          );
        if (!paid?.cf_payment_id)
          throw new StoreError(
            "A matching Cashfree payment is still being verified.",
            409,
          );
        return {
          id: `cashfree:${paid.cf_payment_id}`,
          order_id: o.gateway_id,
          currency: "INR",
          amount: cashfreePaise(paid.payment_amount),
          status: "captured",
        };
      },
      async refund(o, record) {
        let result;
        try {
          result = await call(
            `/orders/${o.gateway_id}/refunds/${record.receipt}`,
          );
        } catch (e) {
          if (e.upstreamStatus !== 404) throw e;
          result = await call(
            `/orders/${o.gateway_id}/refunds`,
            {
              refund_id: record.receipt,
              refund_amount: o.total / 100,
              refund_note: "Order cancellation",
              refund_speed: "STANDARD",
            },
            record.receipt,
          );
        }
        if (
          result.order_id !== o.gateway_id ||
          result.refund_id !== record.receipt ||
          result.refund_currency !== "INR" ||
          cashfreePaise(result.refund_amount) !== o.total
        )
          throw new StoreError(
            "Cashfree refund does not match this order.",
            409,
          );
        return {
          id: `cashfree:${record.receipt}`,
          payment_id: o.payment_id,
          amount: cashfreePaise(result.refund_amount),
          status: refundStatus(result.refund_status),
        };
      },
    };
  }
  return providers;
}
