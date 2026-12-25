import { openDatabase } from "./database.js";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { nurseryPhotos } from "../src/data/nurseryPhotos.js";
export class StoreError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export const hash = (value) => createHash("sha256").update(value).digest("hex");
export const unitPrice = (p) =>
  Math.round((p.price * (100 - p.discount)) / 100);
export const defaultSettings = {
  checkoutEnabled: false,
  dispatch: "",
  zones: [],
  policies: {
    shipping: "",
    returns: "",
    privacy: "",
    terms: "",
  },
};
export function validateProduct(input, extraPhotos = []) {
  const p = {
    ...input,
  };
  if (p.reference !== undefined) {
    if (typeof p.reference !== "string")
      throw new StoreError("Enter a valid plant reference.");
    p.reference = p.reference.trim().toUpperCase();
    if (p.reference && !/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(p.reference))
      throw new StoreError(
        "Plant reference can contain up to 40 letters, numbers, hyphens or underscores.",
      );
  }
  if (
    p.deliveryCharge != null &&
    (!Number.isSafeInteger(p.deliveryCharge) ||
      p.deliveryCharge < 0 ||
      p.deliveryCharge > 1000000)
  )
    throw new StoreError("Delivery charge must be between ₹0 and ₹10,000.");
  for (const key of ["name", "description", "size", "shipsAs"]) {
    if (
      typeof p[key] !== "string" ||
      p[key].length > (key === "description" ? 2000 : 200)
    )
      throw new StoreError(`Invalid ${key}.`);
    p[key] = p[key].trim();
  }
  if (
    !p.name ||
    !(
      nurseryPhotos.some((x) => x.id === p.photoId) ||
      extraPhotos.includes(p.photoId)
    ) ||
    !["exact", "batch", "enquiry"].includes(p.type)
  )
    throw new StoreError("Choose a name, nursery photograph and listing type.");
  for (const [key, max] of [
    ["price", 100000000],
    ["discount", 90],
    ["stock", 10000],
  ]) {
    if (!Number.isSafeInteger(p[key]) || p[key] < 0 || p[key] > max)
      throw new StoreError(`Invalid ${key}.`);
  }
  if (typeof p.published !== "boolean")
    throw new StoreError("Invalid publication status.");
  if (p.type === "exact" && p.stock > 1)
    throw new StoreError("An exact plant can have at most one available.");
  if (p.type !== "enquiry" && (!p.price || !p.size || !p.shipsAs))
    throw new StoreError(
      "Add price, measured size and shipping format before selling this plant.",
    );
  return p;
}
export function validateAddress(a) {
  if (!a || typeof a !== "object")
    throw new StoreError("Enter your delivery details.");
  const clean = {};
  for (const key of [
    "email",
    "name",
    "mobile",
    "address",
    "city",
    "state",
    "pin",
  ]) {
    if (typeof a[key] !== "string" || !a[key].trim() || a[key].length > 250)
      throw new StoreError(`Enter a valid ${key}.`);
    clean[key] = a[key].trim();
  }
  clean.email = clean.email.toLowerCase();
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email) ||
    !/^[6-9]\d{9}$/.test(clean.mobile) ||
    !/^[1-9]\d{5}$/.test(clean.pin)
  )
    throw new StoreError(
      "Check your email, Indian mobile number and six-digit PIN code.",
    );
  return clean;
}
export function validateSettings(s) {
  if (
    !s ||
    typeof s.checkoutEnabled !== "boolean" ||
    typeof s.dispatch !== "string" ||
    s.dispatch.length > 300 ||
    !Array.isArray(s.zones) ||
    s.zones.length > 50
  )
    throw new StoreError("Invalid delivery settings.");
  const zones = s.zones.map((z) => {
    if (
      typeof z.name !== "string" ||
      z.name.length > 100 ||
      !Number.isSafeInteger(z.fee) ||
      z.fee < 0 ||
      z.fee > 1000000 ||
      !Array.isArray(z.prefixes) ||
      !z.prefixes.length ||
      z.prefixes.length > 200 ||
      z.prefixes.some((p) => !/^\d{1,6}$/.test(p))
    )
      throw new StoreError(
        "Each shipping zone needs a name, fee and PIN prefixes.",
      );
    return {
      name: z.name,
      fee: z.fee,
      prefixes: z.prefixes,
    };
  });
  const policies = {};
  for (const key of Object.keys(defaultSettings.policies)) {
    if (typeof s.policies?.[key] !== "string" || s.policies[key].length > 10000)
      throw new StoreError("Invalid policy text.");
    policies[key] = s.policies[key].trim();
  }
  if (
    s.checkoutEnabled &&
    (!s.dispatch.trim() || Object.values(policies).some((p) => !p))
  )
    throw new StoreError(
      "Set a dispatch estimate and all policies before opening checkout.",
    );
  return {
    checkoutEnabled: s.checkoutEnabled,
    dispatch: s.dispatch.trim(),
    zones,
    policies,
  };
}
export async function openStore(
  path,
  { preview = false, clock = () => Date.now(), database = {} } = {},
) {
  const testing = path === ":memory:";
  const db = await openDatabase({
    connectionString: testing ? process.env.TEST_DATABASE_URL : path,
    embedded:
      testing && !process.env.TEST_DATABASE_URL ? ":memory:" : undefined,
    schema:
      testing && process.env.TEST_DATABASE_URL
        ? "test_" + randomUUID().replaceAll("-", "")
        : undefined,
    ...database,
  });
  const transaction = db.transaction;
  const rowProduct = (row) =>
    row
      ? {
          ...JSON.parse(row.data),
          id: row.id,
          version: row.version,
        }
      : null;
  const product = async (id) =>
    rowProduct(await db.one("SELECT * FROM products WHERE id=$1", [id]));
  const writeProduct = async (p) =>
    await db.exec(
      "UPDATE products SET data=$1, version=version+1 WHERE id=$2",
      [JSON.stringify(p), p.id],
    );
  const settings = async () =>
    JSON.parse((await db.one("SELECT data FROM settings WHERE id=1", [])).data);
  await db.exec(
    "INSERT INTO settings(id,data) VALUES(1,$1) ON CONFLICT DO NOTHING",
    [
      JSON.stringify(
        preview
          ? {
              checkoutEnabled: true,
              dispatch: "Sample: dispatch within 2–3 working days.",
              zones: [
                {
                  name: "Preview delivery",
                  fee: 15000,
                  prefixes: ["1", "2", "3", "4", "5", "6", "7", "8", "9"],
                },
              ],
              policies: {
                shipping:
                  "Preview policy. Sample shipping is ₹150. Nursery delivery rules must be confirmed before launch.",
                returns:
                  "Preview policy. Contact the nursery for damage or cancellation support. Confirm claim windows and refund terms before launch.",
                privacy:
                  "Preview: use fictional details. This local demo stores sample orders on this computer.",
                terms: "Preview only. No real purchase or payment is made.",
              },
            }
          : defaultSettings,
      ),
    ],
  );
  for (const photo of nurseryPhotos) {
    const p = {
      id: photo.id,
      photoId: photo.id,
      reference: photo.reference,
      name: photo.name,
      description: photo.alt,
      type: "enquiry",
      price: 0,
      discount: 0,
      stock: 0,
      size: "",
      shipsAs: "",
      published: true,
    };
    if (preview && photo.id === "arabicum-broad-caudex")
      Object.assign(p, {
        type: "exact",
        price: 240000,
        discount: 10,
        stock: 1,
        size: "Preview: 30–40 cm",
        shipsAs: "Preview: bare root",
      });
    if (preview && photo.id === "crimson-rose-double")
      Object.assign(p, {
        type: "batch",
        price: 65000,
        stock: 8,
        size: "Preview: 15–20 cm",
        shipsAs: "Preview: bare root",
      });
    await db.exec(
      "INSERT INTO products(id,data) VALUES($1,$2) ON CONFLICT DO NOTHING",
      [p.id, JSON.stringify(p)],
    );
  }
  async function order(id) {
    const row = await db.one("SELECT * FROM orders WHERE id=$1", [id]);
    return row
      ? {
          ...row,
          ...JSON.parse(row.data),
        }
      : null;
  }
  async function saveOrder(o) {
    await db.exec(
      "UPDATE orders SET gateway_id=$1,payment_id=$2,payment_status=$3,fulfillment=$4,data=$5 WHERE id=$6",
      [
        o.gateway_id || null,
        o.payment_id || null,
        o.payment_status,
        o.fulfillment,
        JSON.stringify({
          address: o.address,
          items: o.items,
          subtotal: o.subtotal,
          shipping: o.shipping,
          total: o.total,
          tracking: o.tracking || null,
          link: o.link,
        }),
        o.id,
      ],
    );
  }
  async function audit(actor, action) {
    await db.exec("INSERT INTO audit(actor,action,created) VALUES($1,$2,$3)", [
      actor,
      action,
      clock(),
    ]);
  }
  async function release(o) {
    for (const item of o.items) {
      const p = await product(item.id);
      p.stock += item.quantity;
      await writeProduct(p);
    }
  }
  async function rejectPaymentSetup(id) {
    return transaction(async () => {
      const o = await order(id);
      if (o?.payment_status !== "pending") return;
      const changed = await db.exec(
        "UPDATE payment_attempts SET state='rejected' WHERE order_id=$1 AND state='creating'",
        [id],
      );
      if (!Number(changed.changes)) return;
      await release(o);
      o.payment_status = "expired";
      await saveOrder(o);
    });
  }
  async function expire() {
    return await transaction(async () => {
      const rows = await db.many(
        "SELECT id FROM orders WHERE payment_status='pending' AND expires<=$1",
        [clock()],
      );
      for (const row of rows) {
        const o = await order(row.id);
        await release(o);
        o.payment_status = "expired";
        await saveOrder(o);
      }
    });
  }
  async function quote(items, pin) {
    const delivery = await settings();
    if (!delivery.checkoutEnabled)
      throw new StoreError(
        "Online checkout is not open yet. Please enquire with the nursery.",
        503,
      );
    if (!Array.isArray(items) || !items.length || items.length > 50)
      throw new StoreError("Your bag must contain between 1 and 50 plants.");
    const seen = new Set();
    const priced = (
      await Promise.all(
        items.map(async (item) => {
          if (
            !item ||
            typeof item.id !== "string" ||
            seen.has(item.id) ||
            !Number.isInteger(item.quantity) ||
            item.quantity < 1 ||
            item.quantity > 100
          )
            throw new StoreError("Invalid bag quantity.");
          seen.add(item.id);
          const p = await product(item.id);
          if (
            !p ||
            !p.published ||
            p.type === "enquiry" ||
            p.stock < item.quantity
          )
            throw new StoreError(
              `${p?.name || "This plant"} is no longer available in that quantity.`,
              409,
            );
          return {
            id: p.id,
            name: p.name,
            reference: p.reference,
            photoId: p.photoId,
            type: p.type,
            size: p.size,
            shipsAs: p.shipsAs,
            quantity: item.quantity,
            unit: unitPrice(p),
            regular: p.price,
            deliveryCharge: p.deliveryCharge ?? null,
          };
        }),
      )
    ).sort((a, b) => a.id.localeCompare(b.id));
    if (typeof pin !== "string" || !/^[1-9]\d{5}$/.test(pin))
      throw new StoreError("Enter a six-digit delivery PIN code.");
    // Longest matching prefix wins, making a specific PIN override a broader zone.
    const candidates = delivery.zones
      .flatMap((z) =>
        z.prefixes
          .filter((p) => pin.startsWith(p))
          .map((p) => ({
            zone: z,
            length: p.length,
          })),
      )
      .sort((a, b) => b.length - a.length);
    if (delivery.zones.length && !candidates.length)
      throw new StoreError(
        "We do not currently ship to this PIN. Please contact the nursery.",
      );
    const subtotal = priced.reduce((sum, p) => sum + p.unit * p.quantity, 0),
      // Each listing contributes its charge once, regardless of quantity.
      // Legacy/blank charges share one zone fee; without zones that fee is zero.
      listingShipping = priced.reduce(
        (sum, p) => sum + (p.deliveryCharge ?? 0),
        0,
      ),
      shipping =
        listingShipping +
        (priced.some((p) => p.deliveryCharge == null)
          ? (candidates[0]?.zone.fee ?? 0)
          : 0);
    const result = {
      items: priced,
      subtotal,
      shipping,
      total: subtotal + shipping,
      dispatch: delivery.dispatch,
    };
    return {
      ...result,
      quoteHash: hash(JSON.stringify(result)),
    };
  }
  async function reserve({
    provider,
    items,
    address,
    requestKey,
    quoteHash,
    userId = null,
    token,
    origin,
  }) {
    await expire();
    if (
      !Array.isArray(items) ||
      !items.length ||
      items.some((i) => !i || typeof i.id !== "string")
    )
      throw new StoreError("Your bag contains invalid items.");
    const clean = validateAddress(address);
    if (
      !/^[a-f0-9-]{36}$/.test(requestKey || "") ||
      typeof token !== "string" ||
      token.length < 32 ||
      token.length > 200
    )
      throw new StoreError("Invalid checkout request.");
    const fingerprint = hash(
      JSON.stringify({
        items: [...items].sort((a, b) => a.id.localeCompare(b.id)),
        address: clean,
        userId,
      }),
    );
    return await transaction(async () => {
      const existing = await db.one(
        "SELECT id,fingerprint,token_hash FROM orders WHERE request_key=$1",
        [requestKey],
      );
      if (existing) {
        if (
          existing.fingerprint !== fingerprint ||
          existing.token_hash !== hash(token)
        )
          throw new StoreError(
            "Checkout request has changed. Review your bag again.",
            409,
          );
        return await order(existing.id);
      }
      const q = await quote(items, clean.pin);
      if (q.quoteHash !== quoteHash)
        throw new StoreError(
          "Prices or delivery changed. Review the updated total before paying.",
          409,
        );
      for (const item of q.items) {
        const p = await product(item.id);
        p.stock -= item.quantity;
        await writeProduct(p);
      }
      const id = randomUUID(),
        now = clock();
      const link = origin
        ? `${origin}/#/order/${id}?access=${encodeURIComponent(token)}`
        : undefined;
      await db.exec(
        "INSERT INTO orders(id,email,user_id,token_hash,request_key,fingerprint,payment_status,fulfillment,expires,created,data) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
        [
          id,
          clean.email,
          userId,
          hash(token),
          requestKey,
          fingerprint,
          "pending",
          "unfulfilled",
          // Cashfree requires strictly more than 15 minutes when the request arrives.
          now + (provider === "cashfree" ? 16 : 15) * 60 * 1000,
          now,
          JSON.stringify({
            ...q,
            address: clean,
            link,
          }),
        ],
      );
      return await order(id);
    });
  }
  async function notify(o, event, subject, body) {
    await db.exec(
      "INSERT INTO outbox(id,order_id,subject,body) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
      [
        `${o.id}:${event}`,
        o.id,
        subject,
        `${body}\n\nOrder: ${o.id}\nTotal: INR ${(o.total / 100).toFixed(2)}\n\n${o.link ? `Private order link (do not share): ${o.link}\n\n` : ""}You can also sign in with ${o.email} to view your order.`,
      ],
    );
  }
  async function confirm(id, payment, eventId) {
    return await transaction(async () => {
      if (
        eventId &&
        (await db.one("SELECT id FROM events WHERE id=$1", [eventId]))
      )
        return await order(id);
      const o = await order(id);
      if (!o) throw new StoreError("Order not found.", 404);
      if (
        payment.order_id !== o.gateway_id ||
        payment.currency !== "INR" ||
        payment.amount !== o.total ||
        payment.status !== "captured"
      )
        throw new StoreError(
          "Payment is not a matching captured payment.",
          409,
        );
      if (
        o.payment_status === "paid" ||
        o.payment_status === "refunded" ||
        o.payment_status === "refund_pending" ||
        o.payment_status === "refund_required"
      ) {
        if (o.payment_id !== payment.id)
          throw new StoreError("A different payment is already recorded.", 409);
      } else {
        // Expired holds may have been sold. Never silently confirm an unfulfillable order.
        if (o.payment_status !== "pending") {
          const available = (
            await Promise.all(
              o.items.map(async (item) => {
                const p = await product(item.id);
                return p && p.stock >= item.quantity;
              }),
            )
          ).every(Boolean);
          if (available)
            for (const item of o.items) {
              const p = await product(item.id);
              p.stock -= item.quantity;
              await writeProduct(p);
            }
          o.payment_status = available ? "paid" : "refund_required";
          o.fulfillment = available ? "unfulfilled" : "cancelled";
        } else o.payment_status = "paid";
        o.payment_id = payment.id;
        await saveOrder(o);
        await notify(
          o,
          "payment",
          o.payment_status === "paid"
            ? "Your Adenium Heaven order is confirmed"
            : "Your payment needs nursery attention",
          o.payment_status === "paid"
            ? "Thank you. Your plants are reserved and we will update you when they dispatch."
            : "Your payment arrived after stock was released. The nursery will arrange a resolution or refund.",
        );
      }
      if (eventId)
        await db.exec("INSERT INTO events(id,created) VALUES($1,$2)", [
          eventId,
          clock(),
        ]);
      return o;
    });
  }
  function publicOrder(o) {
    return {
      id: o.id,
      created: o.created,
      expires: o.expires,
      paymentStatus: o.payment_status,
      fulfillment: o.fulfillment,
      gatewayId: o.gateway_id,
      address: o.address,
      items: o.items,
      subtotal: o.subtotal,
      shipping: o.shipping,
      total: o.total,
      tracking: o.tracking,
    };
  }
  return {
    db,
    transaction,
    product,
    order,
    settings,
    expire,
    rejectPaymentSetup,
    quote,
    reserve,
    confirm,
    saveOrder,
    publicOrder,
    audit,
    notify,
    catalog: async (admin = false) =>
      (await db.many("SELECT * FROM products ORDER BY sort_order", []))
        .map(rowProduct)
        .filter((p) => admin || p.published),
    async updateProduct(id, input, actor) {
      await expire();
      return await transaction(async () => {
        const extraPhotos = (await db.many("SELECT id FROM media")).map(
          (row) => row.id,
        );
        const p = validateProduct(input, extraPhotos),
          previous = await product(id);
        if (previous && previous.version !== input.version)
          throw new StoreError(
            "This plant changed in another session. Reload before saving.",
            409,
          );
        const reserved = (
          await db.many(
            "SELECT data FROM orders WHERE payment_status='pending'",
            [],
          )
        )
          .flatMap((o) => JSON.parse(o.data).items)
          .filter((i) => i.id === id)
          .reduce((n, i) => n + i.quantity, 0);
        if (p.type === "exact" && p.stock + reserved > 1)
          throw new StoreError(
            "This exact plant is currently reserved at checkout.",
            409,
          );
        if (previous && reserved && p.type !== previous.type)
          throw new StoreError(
            "Wait until active checkout reservations end before changing listing type.",
            409,
          );
        const next = {
          ...p,
          id,
          reference:
            p.reference ||
            previous?.reference ||
            `AH-${randomBytes(3).toString("hex").toUpperCase()}`,
        };
        if (
          await db.one(
            "SELECT id FROM products WHERE id<>$1 AND upper(data::jsonb->>'reference')=$2 LIMIT 1",
            [id, next.reference.toUpperCase()],
          )
        )
          throw new StoreError(
            "This plant reference is already used by another listing.",
            409,
          );
        // Older clients omit this new field; preserve the saved delivery charge.
        if (
          p.deliveryCharge === undefined &&
          previous?.deliveryCharge !== undefined
        )
          next.deliveryCharge = previous.deliveryCharge;
        delete next.version;
        if (previous) await writeProduct(next);
        else
          await db.exec("INSERT INTO products(id,data) VALUES($1,$2)", [
            id,
            JSON.stringify(next),
          ]);
        await audit(actor, `product:${id}`);
        return await product(id);
      });
    },
    async updateSettings(input, actor) {
      return transaction(async () => {
        const s = validateSettings(input);
        await db.exec("UPDATE settings SET data=$1 WHERE id=1", [
          JSON.stringify(s),
        ]);
        await audit(actor, "delivery-settings");
        return s;
      });
    },
    async ownedOrders(user) {
      return await Promise.all(
        (
          await db.many(
            "SELECT id FROM orders WHERE user_id=$1 OR email=$2 ORDER BY created DESC LIMIT 100",
            [user.id, user.email.toLowerCase()],
          )
        ).map(async (r) => publicOrder(await order(r.id))),
      );
    },
    async adminOrders() {
      return await Promise.all(
        (
          await db.many(
            "SELECT id FROM orders ORDER BY created DESC LIMIT 200",
            [],
          )
        ).map(async (r) => publicOrder(await order(r.id))),
      );
    },
    async fulfill(id, state, tracking, actor) {
      return await transaction(async () => {
        const o = await order(id);
        if (!o || o.payment_status !== "paid")
          throw new StoreError(
            "Only paid orders can be prepared or dispatched.",
            409,
          );
        const transitions = {
          unfulfilled: ["packing"],
          packing: ["shipped"],
          shipped: ["delivered"],
          delivered: [],
        };
        if (!transitions[o.fulfillment]?.includes(state))
          throw new StoreError("Invalid fulfilment transition.", 409);
        if (
          state === "shipped" &&
          (!tracking ||
            typeof tracking.courier !== "string" ||
            !tracking.courier.trim() ||
            tracking.courier.length > 100 ||
            typeof tracking.number !== "string" ||
            !tracking.number.trim() ||
            tracking.number.length > 150)
        )
          throw new StoreError("Enter courier and tracking number.");
        o.fulfillment = state;
        if (state === "shipped") {
          o.tracking = {
            courier: tracking.courier.trim(),
            number: tracking.number.trim(),
          };
          await notify(
            o,
            "shipping",
            "Your Adenium Heaven order has dispatched",
            `Courier: ${o.tracking.courier}\nTracking number: ${o.tracking.number}`,
          );
        }
        await saveOrder(o);
        await audit(actor, `order:${id}:${state}`);
        return publicOrder(o);
      });
    },
    async beginRefund(id, actor) {
      return await transaction(async () => {
        const o = await order(id);
        if (
          !o ||
          !["paid", "refund_required", "refund_pending"].includes(
            o.payment_status,
          )
        )
          throw new StoreError("This order cannot be refunded.", 409);
        const existing = await db.one(
          "SELECT * FROM refunds WHERE order_id=$1",
          [id],
        );
        if (existing)
          return {
            order: o,
            refund: existing,
          };
        const receipt = randomUUID();
        await db.exec(
          "INSERT INTO refunds(order_id,receipt,status) VALUES($1,$2,$3)",
          [id, receipt, "pending"],
        );
        o.payment_status = "refund_pending";
        await saveOrder(o);
        await audit(actor, `refund:${id}`);
        return {
          order: o,
          refund: {
            receipt,
            status: "pending",
          },
        };
      });
    },
    async finishRefund(id, refund) {
      return await transaction(async () => {
        const o = await order(id);
        if (
          !o ||
          o.payment_id !== refund.payment_id ||
          refund.amount !== o.total
        )
          throw new StoreError("Refund does not match the order.", 409);
        const pending = await db.one(
          "SELECT * FROM refunds WHERE order_id=$1",
          [id],
        );
        if (
          !pending ||
          (pending.gateway_id && pending.gateway_id !== refund.id)
        )
          throw new StoreError("Refund was not initiated by this shop.", 409);
        if (
          pending.status === "processed" ||
          (pending.status === "failed" && refund.status === "pending")
        )
          return publicOrder(o);
        if (!["processed", "pending", "failed"].includes(refund.status))
          throw new StoreError("Unknown refund status.");
        await db.exec(
          "UPDATE refunds SET gateway_id=$1,status=$2 WHERE order_id=$3",
          [refund.id, refund.status, id],
        );
        o.payment_status =
          refund.status === "processed"
            ? "refunded"
            : refund.status === "failed"
              ? "refund_required"
              : "refund_pending";
        if (refund.status === "processed") {
          o.fulfillment = "cancelled";
          await notify(
            o,
            "refund",
            "Your Adenium Heaven refund is processed",
            "Your full refund has been processed. Bank credit timing depends on the payment method.",
          );
        }
        // Live plants need inspection. Refunds never automatically restock.
        await saveOrder(o);
        return publicOrder(o);
      });
    },
  };
}
