import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { createAuth } from "./auth.js";
import nodemailer from "nodemailer";
import { randomBytes, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { openStore, StoreError, hash, validateAddress } from "./store.js";
import { openCommunity } from "./community.js";
import { createPayments } from "./payments.js";
import { paymentRoutes } from "./payment-routes.js";
import { createStorage, storageRoutes } from "./storage.js";
export async function createApp({
  store,
  preview = false,
  origin = "http://127.0.0.1:5173",
  auth,
  providers = {},
  phonepeCheckoutEnabled = false,
  cashfreeCheckoutEnabled = false,
  storage,
  mailer,
  trustProxy = false,
} = {}) {
  const app = express(),
    sessions = new Map();
  const community = await openCommunity(store);
  const paymentProviders = ["phonepe", "cashfree"].map((id) => ({
    id,
    name: id === "phonepe" ? "PhonePe" : "Cashfree",
    enabled: Boolean(
      (preview || providers[id]) &&
      (id === "phonepe" ? phonepeCheckoutEnabled : cashfreeCheckoutEnabled),
    ),
  }));
  const payments = await paymentRoutes(app, {
    store,
    providers,
    preview,
    origin,
    phonepeCheckoutEnabled,
    cashfreeCheckoutEnabled,
  });
  app.locals.flushPayments = payments.flush;
  app.disable("x-powered-by");
  app.set("trust proxy", trustProxy ? "loopback" : false);
  const formAction = ["'self'"];
  if (cashfreeCheckoutEnabled && providers.cashfree?.mode === "sandbox")
    formAction.push("https://sandbox.cashfree.com");
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          formAction,
          scriptSrc: ["'self'", "https://sdk.cashfree.com"],
          styleSrc: [
            "'self'",
            "'unsafe-inline'",
            "https://fonts.googleapis.com",
          ],
          fontSrc: ["'self'", "https://fonts.gstatic.com"],
          imgSrc: ["'self'", "data:", "blob:"],
          connectSrc: ["'self'", "https://*.cashfree.com"],
          frameSrc: ["https://*.cashfree.com"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          upgradeInsecureRequests: null,
        },
      },
    }),
  );
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (
      preview &&
      !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
        req.socket.remoteAddress,
      )
    )
      return res.status(403).json({
        error: "Preview is available only on this computer.",
      });
    if (
      !["GET", "HEAD"].includes(req.method) &&
      !["/webhooks/phonepe", "/webhooks/cashfree"].includes(req.path) &&
      req.get("Origin") !== origin
    )
      return res.status(403).json({
        error: "Request origin is not allowed.",
      });
    next();
  });
  app.use(
    "/api",
    rateLimit({
      windowMs: 60000,
      limit: 180,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: {
        error: "Too many requests. Please wait a minute.",
      },
    }),
  );
  payments.webhooks();
  app.use(
    express.json({
      limit: "64kb",
    }),
  );
  app.use("/api", async (req, res, next) => {
    try {
      if (preview) {
        const cookie = req
          .get("Cookie")
          ?.split(";")
          .map((s) => s.trim())
          .find((s) => s.startsWith("ah_preview="))
          ?.slice(11);
        const session = sessions.get(cookie);
        if (session && session.expires > Date.now()) req.user = session.user;
      } else if (auth) req.user = await auth.getUser(req);
      next();
    } catch (e) {
      next(e);
    }
  });
  if (!preview) auth?.mount?.(app);
  const customer = (req, res, next) =>
    req.user ? next() : next(new StoreError("Please sign in.", 401));
  const admin = (req, res, next) =>
    req.user?.admin && (preview || req.user.aal === "aal2")
      ? next()
      : next(
          new StoreError(
            "Owner access and authenticator verification are required.",
            403,
          ),
        );
  const own = async (req, id) => {
    const o = await store.order(id);
    if (!o) throw new StoreError("Order not found.", 404);
    const token = req.get("x-order-token");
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
  app.get("/api/config", async (req, res) =>
    res.json({
      preview,
      paymentProviders,
      paymentsReady: paymentProviders.some((p) => p.enabled),
      storageReady: Boolean(storage),
      accountsReady: preview || Boolean(auth?.ready),
      settings: await store.settings(),
    }),
  );
  app.get("/api/products", async (req, res) => {
    await store.expire();
    res.json(await store.catalog());
  });
  app.get("/api/me", (req, res) => res.json(req.user || null));
  app.get("/api/health", async (req, res) => {
    await store.db.one("SELECT 1 AS ready");
    res.json({ status: "ok" });
  });
  app.post("/api/preview/session", (req, res, next) => {
    if (!preview) return next(new StoreError("Not found.", 404));
    const id = randomBytes(32).toString("hex"),
      owner = req.body.role === "admin";
    const user = {
      id: owner ? "preview-owner" : "preview-customer",
      email: owner ? "owner@example.test" : "plantlover@example.test",
      admin: owner,
      aal: "aal2",
    };
    sessions.set(id, {
      user,
      expires: Date.now() + 8 * 60 * 60 * 1000,
    });
    // Bound memory in a long-running local preview.
    for (const [key, value] of sessions)
      if (value.expires < Date.now()) sessions.delete(key);
    res
      .cookie("ah_preview", id, {
        httpOnly: true,
        sameSite: "strict",
        maxAge: 8 * 60 * 60 * 1000,
        path: "/api",
      })
      .json(user);
  });
  app.post("/api/logout", async (req, res) => {
    const cookie = req
      .get("Cookie")
      ?.split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("ah_preview="))
      ?.slice(11);
    sessions.delete(cookie);
    if (!preview) await auth?.logout(req, res);
    res
      .clearCookie("ah_preview", {
        path: "/api",
      })
      .json({
        ok: true,
      });
  });
  app.post("/api/quote", async (req, res) => {
    await store.expire();
    res.json(await store.quote(req.body.items, req.body.pin));
  });
  app.post("/api/checkout/recover", async (req, res) => {
    await store.expire();
    const row = await store.db.one(
      "SELECT id,token_hash FROM orders WHERE request_key=$1",
      [typeof req.body.requestKey === "string" ? req.body.requestKey : ""],
    );
    if (
      !row ||
      typeof req.body.token !== "string" ||
      hash(req.body.token) !== row.token_hash
    )
      return res.json(null);
    res.json(store.publicOrder(await store.order(row.id)));
  });
  payments.mount({
    admin,
  });
  await storageRoutes(app, {
    store,
    storage,
    admin,
  });
  app.get("/api/orders", customer, async (req, res) =>
    res.json(await store.ownedOrders(req.user)),
  );
  app.get("/api/orders/:id", async (req, res) =>
    res.json(await payments.safeOrder(await own(req, req.params.id))),
  );
  app.post("/api/orders/:id/preview-payment", async (req, res) => {
    if (!preview) throw new StoreError("Not found.", 404);
    const o = await own(req, req.params.id);
    res.json(
      store.publicOrder(
        await store.confirm(o.id, {
          id: `demo_${o.id}`,
          order_id: o.gateway_id,
          status: "captured",
          amount: o.total,
          currency: "INR",
        }),
      ),
    );
  });
  app.get("/api/address", customer, async (req, res) => {
    const row = await store.db.one(
      "SELECT data FROM addresses WHERE user_id=$1",
      [req.user.id],
    );
    res.json(row ? JSON.parse(row.data) : null);
  });
  app.put("/api/address", customer, async (req, res) => {
    const a = validateAddress(req.body);
    await store.db.exec(
      "INSERT INTO addresses(user_id,data) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data",
      [req.user.id, JSON.stringify(a)],
    );
    res.json(a);
  });
  app.get("/api/admin/products", admin, async (req, res) => {
    await store.expire();
    res.json(await store.catalog(true));
  });
  app.put("/api/admin/products/:id", admin, async (req, res) =>
    res.json(await store.updateProduct(req.params.id, req.body, req.user.id)),
  );
  app.post("/api/admin/products", admin, async (req, res) =>
    res
      .status(201)
      .json(await store.updateProduct(randomUUID(), req.body, req.user.id)),
  );
  app.get("/api/admin/orders", admin, async (req, res) =>
    res.json(await store.adminOrders()),
  );
  app.put("/api/admin/orders/:id/fulfillment", admin, async (req, res) =>
    res.json(
      await store.fulfill(
        req.params.id,
        req.body.state,
        req.body.tracking,
        req.user.id,
      ),
    ),
  );
  app.put("/api/admin/settings", admin, async (req, res) =>
    res.json(await store.updateSettings(req.body, req.user.id)),
  );
  app.get("/api/admin/health", admin, async (req, res) =>
    res.json({
      preview,
      payments: paymentProviders.some((p) => p.enabled),
      paymentProviders: Object.keys(providers),
      storage: Boolean(storage),
      email: Boolean(mailer),
      accounts: preview || Boolean(auth?.ready),
      pendingEmails: (
        await store.db.one("SELECT count(*) AS n FROM outbox WHERE sent=0", [])
      ).n,
    }),
  );
  app.get("/api/community", async (req, res) =>
    res.json({
      ...(await community.list({
        productId: req.query.productId,
        before: req.query.before,
      })),
      summary: req.query.productId
        ? await community.summary(req.query.productId)
        : null,
    }),
  );
  app.get("/api/community/mine", customer, async (req, res) =>
    res.json(
      await community.list({
        scope: "mine",
        user: req.user,
        productId: req.query.productId,
        before: req.query.before,
      }),
    ),
  );
  app.post(
    "/api/community",
    customer,
    rateLimit({
      windowMs: 60000,
      limit: 5,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: {
        error: "Please wait a minute before sending another message.",
      },
    }),
    async (req, res) =>
      res.status(201).json(await community.submit(req.body, req.user)),
  );
  app.get("/api/admin/community", admin, async (req, res) =>
    res.json(
      await community.list({
        scope: "admin",
        before: req.query.before,
        status: req.query.status || "all",
      }),
    ),
  );
  app.put("/api/admin/community/:id", admin, async (req, res) =>
    res.json(await community.moderate(req.params.id, req.body, req.user.id)),
  );
  app.use("/api", (req, res) =>
    res.status(404).json({
      error: "Not found.",
    }),
  );
  const dist = resolve(fileURLToPath(new URL("../dist", import.meta.url)));
  app.use(express.static(dist));
  app.get("/{*path}", (req, res) => res.sendFile(resolve(dist, "index.html")));
  app.use((err, req, res, _next) => {
    const status = err.status || 500;
    if (status >= 500) console.error("Commerce request failed:", err.name);
    res.status(status).json({
      error:
        status >= 500 && !(err instanceof StoreError)
          ? "The service is temporarily unavailable. Your bag is saved."
          : err.message,
    });
  });
  return app;
}
export function services(env = process.env, store) {
  const mailer =
    env.SMTP_HOST && env.MAIL_FROM
      ? nodemailer.createTransport({
          host: env.SMTP_HOST,
          port: Number(env.SMTP_PORT || 587),
          secure: Number(env.SMTP_PORT) === 465,
          auth: env.SMTP_USER
            ? {
                user: env.SMTP_USER,
                pass: env.SMTP_PASS,
              }
            : undefined,
        })
      : null;
  return {
    auth: store
      ? createAuth({
          db: store.db,
          mailer,
          from: env.MAIL_FROM,
          secret: env.AUTH_SECRET,
          secure: env.APP_ORIGIN?.startsWith("https://"),
        })
      : null,
    mailer,
    cashfreeCheckoutEnabled: env.CASHFREE_CHECKOUT_ENABLED === "true",
    trustProxy: env.TRUST_PROXY === "loopback",
    providers: createPayments(env),
    phonepeCheckoutEnabled: env.PHONEPE_CHECKOUT_ENABLED === "true",
    storage: createStorage(env),
  };
}
export async function flushMail(store, mailer, from) {
  if (!mailer) return;
  for (const row of await store.db.many(
    "SELECT * FROM outbox WHERE sent=0 AND attempts<10 LIMIT 10",
    [],
  )) {
    try {
      await store.db.exec("UPDATE outbox SET attempts=attempts+1 WHERE id=$1", [
        row.id,
      ]);
      await mailer.sendMail({
        from,
        to: (await store.order(row.order_id)).email,
        subject: row.subject,
        text: row.body,
        messageId: `<${hash(row.id)}@adeniumheaven>`,
      });
      await store.db.exec("UPDATE outbox SET sent=1 WHERE id=$1", [row.id]);
    } catch {
      console.error("Order email delivery will be retried.");
    }
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const preview = process.argv.includes("--preview");
  if (preview && process.env.NODE_ENV === "production")
    throw new Error("Preview mode cannot run in production.");
  const origin = process.env.APP_ORIGIN || "http://127.0.0.1:5173";
  if (preview && !["localhost", "127.0.0.1"].includes(new URL(origin).hostname))
    throw new Error("Preview origin must be local.");
  if (process.env.NODE_ENV === "production" && !origin.startsWith("https://"))
    throw new Error("Production APP_ORIGIN must use HTTPS.");
  const store = await openStore(
      preview ? undefined : process.env.DATABASE_URL,
      {
        preview,
        ...(preview
          ? { database: { embedded: ".data/preview-postgres" } }
          : {}),
      },
    ),
    configured = services(process.env, store);
  const app = await createApp({
    store,
    preview,
    origin,
    ...configured,
  });
  const server = app.listen(
    Number(process.env.PORT || 3001),
    process.env.HOST || "127.0.0.1",
    () =>
      console.log(
        `Commerce API: http://127.0.0.1:${process.env.PORT || 3001} (${preview ? "LOCAL PREVIEW — sample orders only" : "configured services"})`,
      ),
  );
  let sending = false;
  const timer = setInterval(async () => {
    if (!sending) {
      sending = true;
      try {
        await store.expire();
        await app.locals.flushPayments();
        if (!preview) await configured.auth?.cleanup();
        await flushMail(
          store,
          preview ? null : configured.mailer,
          process.env.MAIL_FROM,
        );
      } catch {
        console.error("Background work will be retried.");
      } finally {
        sending = false;
      }
    }
  }, 30000);
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () => {
      clearInterval(timer);
      server.close(async () => {
        await store.db.close();
        process.exit(0);
      });
    });
}
