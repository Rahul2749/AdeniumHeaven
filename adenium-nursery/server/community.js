import { StoreError } from "./store.js";

// Messages stay private unless their author explicitly permits publication.
// Reviews are public submissions, held for moderation before appearing on a plant.
export async function openCommunity(store) {
  const { db, transaction, audit } = store;
  const text = (value, label, min, max) => {
    if (
      typeof value !== "string" ||
      value.trim().length < min ||
      value.trim().length > max
    )
      throw new StoreError(`${label} must contain ${min}–${max} characters.`);
    return value.trim();
  };
  const present = (row, privateView = false) => ({
    id: row.id,
    name: row.name,
    kind: row.kind,
    productId: row.product_id,
    rating: row.rating,
    body: row.body,
    reply: row.reply,
    created: row.created,
    updated: row.updated,
    verified: Boolean(row.verified),
    ...(privateView
      ? {
          email: row.email,
          status: row.status,
          public: Boolean(row.public),
          version: row.version,
        }
      : {}),
  });
  const get = async (id) =>
    await db.one("SELECT * FROM community WHERE id=$1", [id]);
  async function list({
    scope = "public",
    productId,
    user,
    before,
    status = "all",
  } = {}) {
    const conditions = [],
      values = [];
    if (scope === "public") {
      conditions.push("public=1 AND status='published'");
      if (productId) {
        conditions.push(`product_id=$${values.length + 1}`);
        values.push(productId);
      } else conditions.push("product_id IS NULL");
    } else if (scope === "mine") {
      conditions.push(`user_id=$${values.length + 1}`);
      values.push(user.id);
      if (productId) {
        conditions.push(`product_id=$${values.length + 1}`);
        values.push(productId);
      } else conditions.push("product_id IS NULL");
    } else if (scope === "admin") {
      if (!["all", "pending", "published", "hidden"].includes(status))
        throw new StoreError("Invalid message filter.");
      if (status !== "all") {
        conditions.push(`status=$${values.length + 1}`);
        values.push(status);
      }
    } else throw new StoreError("Invalid message scope.");
    if (before !== undefined) {
      if (
        !/^\d+$/.test(String(before)) ||
        !Number.isSafeInteger(Number(before))
      )
        throw new StoreError("Invalid page cursor.");
      conditions.push(`id<$${values.length + 1}`);
      values.push(Number(before));
    }
    const rows = await db.many(
      `SELECT * FROM community ${conditions.length ? "WHERE " + conditions.join(" AND ") : ""} ORDER BY id DESC LIMIT 21`,
      [...values],
    );
    const items = rows.slice(0, 20);
    return {
      items: items.map((r) => present(r, scope !== "public")),
      next: rows.length > 20 ? items.at(-1).id : null,
    };
  }
  async function summary(productId) {
    const row = await db.one(
      "SELECT count(*) AS count,avg(rating) AS average FROM community WHERE product_id=$1 AND kind='review' AND public=1 AND status='published'",
      [productId],
    );
    return {
      count: row.count,
      average: row.average ? Number(Number(row.average).toFixed(1)) : null,
    };
  }
  return {
    list,
    summary,
    async submit(input, user) {
      return await transaction(async () => {
        if (!["review", "question", "feedback"].includes(input.kind))
          throw new StoreError("Choose a review, question or feedback.");
        const name = text(input.name, "Display name", 2, 60),
          body = text(input.body, "Message", 10, 3000);
        const productId = input.productId || null;
        if (
          productId &&
          (typeof productId !== "string" ||
            !(await store.product(productId))?.published)
        )
          throw new StoreError("Plant not found.", 404);
        if (typeof input.public !== "boolean")
          throw new StoreError(
            "Choose whether your message can be shared publicly.",
          );
        if (
          input.kind === "review" &&
          (!productId ||
            !Number.isInteger(input.rating) ||
            input.rating < 1 ||
            input.rating > 5 ||
            !input.public)
        )
          throw new StoreError(
            "A product review needs a plant, a 1–5 star rating and permission to publish.",
          );
        if (
          input.kind === "review" &&
          (await db.one(
            "SELECT id FROM community WHERE user_id=$1 AND product_id=$2 AND kind='review'",
            [user.id, productId],
          ))
        )
          throw new StoreError("You have already reviewed this plant.", 409);
        const recent = await db.one(
          "SELECT count(*) AS n FROM community WHERE user_id=$1 AND created>$2",
          [user.id, Date.now() - 60 * 60 * 1000],
        );
        if (recent.n >= 10)
          throw new StoreError(
            "You have sent several messages. Please try again later.",
            429,
          );
        const verified =
          productId &&
          (await store.ownedOrders(user)).some(
            (o) =>
              o.paymentStatus === "paid" &&
              o.fulfillment === "delivered" &&
              o.items.some((i) => i.id === productId),
          );
        const now = Date.now(),
          result = await db.exec(
            "INSERT INTO community(user_id,email,name,kind,product_id,rating,body,public,created,updated,verified) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id",
            [
              user.id,
              user.email.toLowerCase(),
              name,
              input.kind,
              productId,
              input.kind === "review" ? input.rating : null,
              body,
              input.public ? 1 : 0,
              now,
              now,
              verified ? 1 : 0,
            ],
          );
        return present(await get(result.rows[0].id), true);
      });
    },
    async moderate(id, input, actor) {
      return await transaction(async () => {
        const previous = await get(id);
        if (!previous) throw new StoreError("Message not found.", 404);
        if (input.version !== previous.version)
          throw new StoreError(
            "This message changed. Reload before saving.",
            409,
          );
        if (!["pending", "published", "hidden"].includes(input.status))
          throw new StoreError("Invalid moderation status.");
        if (input.status === "published" && !previous.public)
          throw new StoreError(
            "The customer chose a private message. It cannot be published.",
          );
        const reply =
          input.reply === "" ? "" : text(input.reply, "Reply", 2, 3000);
        await db.exec(
          "UPDATE community SET status=$1,reply=$2,updated=$3,version=version+1 WHERE id=$4",
          [input.status, reply, Date.now(), id],
        );
        await audit(actor, `community:${id}:${input.status}`);
        return present(await get(id), true);
      });
    },
  };
}
