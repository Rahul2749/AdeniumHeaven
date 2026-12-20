import { openStore } from "./store.js";
const store = await openStore(process.env.DATABASE_URL);
try {
  console.log(
    `PostgreSQL schema is ready. ${(await store.catalog(true)).length} nursery listings; existing values were kept. Checkout is closed on a fresh database.`,
  );
} finally {
  await store.db.close();
}
