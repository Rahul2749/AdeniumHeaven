import express from "express";
import { rateLimit } from "express-rate-limit";
import { StoreError, hash } from "./store.js";
export async function paymentRoutes(
  app,
  {
    store,
    providers = {},
    preview,
    origin,
    phonepeCheckoutEnabled = false,
    cashfreeCheckoutEnabled = false,
  },
) {
  const assertCheckoutEnabled = (id) => {
    if (id === "cashfree" && !cashfreeCheckoutEnabled)
      throw new StoreError(
        "Cashfree is currently unavailable. Online payments will open soon.",
        503,
      );
    if (id === "phonepe" && !phonepeCheckoutEnabled)
      throw new StoreError(
        "PhonePe is currently unavailable. Please choose Cashfree.",
        503,
      );
  };
  const attempt = async (id) =>
    await store.db.one("SELECT * FROM payment_attempts WHERE order_id=$1", [
      id,
    ]);
  const providerFor = async (o) => {
    const a = await attempt(o.id),
      p = a && providers[a.provider];
    if (!p)
      throw new StoreError(
        "This order’s payment provider is not configured.",
        503,
      );
    return p;
  };
  async function reconcile(o) {
    if (preview) return o;
    if ((await attempt(o.id))?.state === "rejected") return o;
    const p = await providerFor(o);
    if (["pending", "expired"].includes(o.payment_status)) {
      const paid = await p.payment(o);
      if (paid) await store.confirm(o.id, paid);
    }
    const refund = await store.db.one(
      "SELECT * FROM refunds WHERE order_id=$1",
      [o.id],
    );
    if (
      refund &&
      ["refund_pending", "refund_required"].includes(
        (await store.order(o.id)).payment_status,
      )
    )
      await store.finishRefund(o.id, await p.refund(o, refund));
    return await store.order(o.id);
  }
  async function safeOrder(o) {
    return {
      ...store.publicOrder(o),
      paymentProvider: (await attempt(o.id))?.provider || "legacy",
    };
  }
  const own = async (req, id) => {
    const o = await store.order(id),
      token = req.get("x-order-token");
    if (!o) throw new StoreError("Order not found.", 404);
    if (
      !(req.user?.admin && (preview || req.user.aal === "aal2")) &&
      !(
        req.user &&
        (req.user.id === o.user_id || req.user.email.toLowerCase() === o.email)
      ) &&
      !(token && hash(token) === o.token_hash)
    )
      throw new StoreError(
        "Sign in with the order email or use its private link.",
        403,
      );
    return o;
  };
  function webhooks() {
    for (const [id, p] of Object.entries(providers))
      app.post(
        `/api/webhooks/${id}`,
        express.raw({
          type: "application/json",
          limit: "256kb",
        }),
        async (req, res, next) => {
          try {
            if (preview || !p.verifyWebhook(req.body, req.headers))
              throw new StoreError("Invalid webhook authentication.", 401);
            const event = JSON.parse(req.body.toString()),
              merchant = p.eventOrder(event);
            if (typeof merchant === "string") {
              const row = await store.db.one(
                "SELECT order_id FROM payment_attempts WHERE provider=$1 AND merchant_id=$2",
                [id, merchant],
              );
              if (row)
                await store.db.exec(
                  "INSERT INTO payment_webhook_jobs(id,order_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
                  [`${id}:${hash(req.body)}`, row.order_id],
                );
            }
            res.json({
              received: true,
            });
          } catch (e) {
            next(e);
          }
        },
      );
  }
  function mount({ admin }) {
    app.post(
      "/api/checkout",
      rateLimit({
        windowMs: 60000,
        limit: 10,
        standardHeaders: "draft-8",
        legacyHeaders: false,
      }),
      async (req, res, next) => {
        try {
          const selected = req.body.provider || "cashfree";
          assertCheckoutEnabled(selected);
          if (
            !["phonepe", "cashfree"].includes(selected) ||
            (!preview && !providers[selected])
          )
            throw new StoreError("Choose an available payment provider.", 503);
          if (req.body.termsAccepted !== true)
            throw new StoreError("Please accept the sale and delivery terms.");
          const o = await store.reserve({
            ...req.body,
            provider: selected,
            userId: req.user?.id || null,
            origin,
          });
          if (o.payment_status !== "pending")
            throw new StoreError(
              "This checkout has ended. Check the saved order.",
              409,
            );
          const merchant = `ah_${o.id.replaceAll("-", "")}`;
          const inserted = await store.db.exec(
            "INSERT INTO payment_attempts(order_id,provider,merchant_id,state) VALUES($1,$2,$3,'creating') ON CONFLICT DO NOTHING",
            [o.id, selected, merchant],
          );
          let a = await attempt(o.id);
          if (a.provider !== selected)
            throw new StoreError(
              "This order already uses a different payment provider. Continue its saved checkout.",
              409,
            );
          if (Number(inserted.changes) === 1) {
            await store.db.exec("UPDATE orders SET gateway_id=$1 WHERE id=$2", [
              merchant,
              o.id,
            ]);
            let data;
            try {
              data = preview
                ? {
                    provider: selected,
                    preview: true,
                  }
                : await providers[selected].create(
                    await store.order(o.id),
                    merchant,
                  );
            } catch (error) {
              // Only a definitive create rejection can release a hold immediately.
              // Timeouts, conflicts and SDK errors can still have a payable session.
              if (
                selected === "cashfree" &&
                [400, 422].includes(error.upstreamStatus)
              ) {
                await store.rejectPaymentSetup(o.id);
                throw new StoreError(
                  "Cashfree could not start payment. Your bag is saved and stock has been released. Please contact the nursery if this continues.",
                  422,
                );
              }
              throw error;
            }
            await store.db.exec(
              "UPDATE payment_attempts SET state='ready',checkout=$1 WHERE order_id=$2",
              [JSON.stringify(data), o.id],
            );
          } else if (a.state === "creating" && !preview) {
            const recovered = await providers[selected].recover(
              await store.order(o.id),
            );
            if (!recovered)
              throw new StoreError(
                "Payment setup is being checked. Use Refresh payment status on the saved order before trying again.",
                409,
              );
            await store.db.exec(
              "UPDATE payment_attempts SET state='ready',checkout=$1 WHERE order_id=$2",
              [JSON.stringify(recovered), o.id],
            );
          }
          a = await attempt(o.id);
          res.json({
            order: await safeOrder(await store.order(o.id)),
            checkout: JSON.parse(a.checkout || "null"),
            preview,
          });
        } catch (e) {
          next(e);
        }
      },
    );
    app.post("/api/orders/:id/reconcile", async (req, res, next) => {
      try {
        await store.expire();
        const o = await own(req, req.params.id);
        res.json(await safeOrder(preview ? o : await reconcile(o)));
      } catch (e) {
        next(e);
      }
    });
    app.post("/api/orders/:id/payment-session", async (req, res, next) => {
      try {
        await store.expire();
        const o = await own(req, req.params.id),
          a = await attempt(o.id);
        if (o.payment_status !== "pending" || !a)
          throw new StoreError("This checkout is no longer active.", 409);
        assertCheckoutEnabled(a.provider);
        if (!preview) {
          const updated = await reconcile(o);
          if (updated.payment_status !== "pending")
            return res.json({
              order: await safeOrder(updated),
              checkout: null,
            });
        }
        let checkout = a.checkout ? JSON.parse(a.checkout) : null;
        if (!checkout && !preview) {
          checkout = await (await providerFor(o)).recover(o);
          if (checkout)
            await store.db.exec(
              "UPDATE payment_attempts SET checkout=$1,state='ready' WHERE order_id=$2",
              [JSON.stringify(checkout), o.id],
            );
        }
        if (!checkout)
          throw new StoreError(
            "Payment setup needs nursery attention. No new payment has been requested.",
            409,
          );
        res.json({
          order: await safeOrder(o),
          checkout,
          preview,
        });
      } catch (e) {
        next(e);
      }
    });
    app.post("/api/admin/orders/:id/refund", admin, async (req, res, next) => {
      try {
        if (req.body.confirm !== "REFUND")
          throw new StoreError("Confirm the full refund first.");
        const original = await store.order(req.params.id);
        if (!original) throw new StoreError("Order not found.", 404);
        if (!preview) await providerFor(original);
        const { order: o, refund } = await store.beginRefund(
          original.id,
          req.user.id,
        );
        const result = preview
          ? {
              id: `preview:${refund.receipt}`,
              payment_id: o.payment_id,
              amount: o.total,
              status: "processed",
            }
          : await (await providerFor(o)).refund(o, refund);
        res.json(await store.finishRefund(o.id, result));
      } catch (e) {
        next(e);
      }
    });
  }
  let flushing = false;
  async function flush() {
    if (flushing || preview) return;
    flushing = true;
    try {
      const jobs = await store.db.many(
        "SELECT * FROM payment_webhook_jobs WHERE done=0 AND next_try<=$1 ORDER BY next_try LIMIT 20",
        [Date.now()],
      );
      for (const job of jobs) {
        try {
          await reconcile(await store.order(job.order_id));
          await store.db.exec(
            "UPDATE payment_webhook_jobs SET done=1 WHERE id=$1",
            [job.id],
          );
        } catch {
          await store.db.exec(
            "UPDATE payment_webhook_jobs SET attempts=attempts+1,next_try=$1 WHERE id=$2",
            [
              Date.now() +
                Math.min(3600000, 30000 * 2 ** Math.min(job.attempts, 7)),
              job.id,
            ],
          );
        }
      }
    } finally {
      flushing = false;
    }
  }
  return {
    webhooks,
    mount,
    safeOrder,
    reconcile,
    flush,
  };
}
