import { readFile } from "node:fs/promises";
import { openStore } from "./store.js";
import { createStorage, photoCatalog } from "./storage.js";
import { nurseryPhotos } from "../src/data/nurseryPhotos.js";
const storage = createStorage();
if (!storage)
  throw new Error("Configure Tigris before migrating nursery photographs.");
const store = await openStore(process.env.DATABASE_URL);
await photoCatalog(store);
try {
  for (const photo of nurseryPhotos) {
    if (await store.db.one("SELECT id FROM media WHERE id=$1", [photo.id]))
      continue;
    // Originals and approved local assets remain intact. The database switches
    // to Tigris only after all responsive objects for this photograph upload.
    const buffer = await readFile(
      new URL(`../public${photo.src}`, import.meta.url),
    );
    const uploaded = await storage.upload(buffer, photo.id);
    const entry = {
      ...photo,
      ...uploaded,
      wholePlant: photo.wholePlant,
      position: photo.position,
      name: photo.name,
      alt: photo.alt,
      reference: photo.reference,
      group: photo.group,
    };
    await store.db.exec("INSERT INTO media(id,data) VALUES($1,$2)", [
      photo.id,
      JSON.stringify(entry),
    ]);
    console.log(`Migrated ${photo.reference}`);
  }
} finally {
  await store.db.close();
}
