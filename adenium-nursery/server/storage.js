import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import sharp from "sharp";
import express from "express";
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { nurseryPhotos } from "../src/data/nurseryPhotos.js";
import { StoreError } from "./store.js";
export const photoWidths = [480, 960, 1440];
export function createStorage(env = process.env, client) {
  if (
    !env.TIGRIS_BUCKET ||
    !env.TIGRIS_ACCESS_KEY_ID ||
    !env.TIGRIS_SECRET_ACCESS_KEY
  )
    return null;
  const endpoint = env.TIGRIS_ENDPOINT || "https://t3.storage.dev";
  if (
    !["https://t3.storage.dev", "https://fly.storage.tigris.dev"].includes(
      endpoint,
    )
  )
    throw new Error("Use an official HTTPS Tigris endpoint.");
  const s3 =
    client ||
    new S3Client({
      endpoint,
      region: "auto",
      credentials: {
        accessKeyId: env.TIGRIS_ACCESS_KEY_ID,
        secretAccessKey: env.TIGRIS_SECRET_ACCESS_KEY,
      },
    });
  return {
    async upload(buffer, id = randomUUID()) {
      if (
        !Buffer.isBuffer(buffer) ||
        !buffer.length ||
        buffer.length > 10 * 1024 * 1024
      )
        throw new StoreError("Upload a photograph smaller than 10 MB.");
      let metadata;
      try {
        metadata = await sharp(buffer, {
          limitInputPixels: 40000000,
        }).metadata();
      } catch {
        throw new StoreError("This file is not a supported photograph.");
      }
      if (
        !["jpeg", "png", "webp"].includes(metadata.format) ||
        metadata.pages > 1
      )
        throw new StoreError("Choose a still JPEG, PNG or WebP photograph.");
      const keys = {};
      for (const width of photoWidths) {
        const key = `nursery/${id}-${width}.webp`,
          body = await sharp(buffer, {
            limitInputPixels: 40000000,
          })
            .rotate()
            .resize({
              width,
              withoutEnlargement: true,
            })
            .webp({
              quality: 85,
            })
            .toBuffer();
        await s3.send(
          new PutObjectCommand({
            Bucket: env.TIGRIS_BUCKET,
            Key: key,
            Body: body,
            ContentType: "image/webp",
            CacheControl: "public,max-age=31536000,immutable",
          }),
        );
        keys[width] = key;
      }
      return {
        id,
        keys,
        src: `/api/media/${id}/1440`,
        srcSet: photoWidths
          .map((w) => `/api/media/${id}/${w} ${w}w`)
          .join(", "),
        position: "50% 50%",
        brightness: 1,
        wholePlant: false,
        group: "Nursery photographs",
      };
    },
    async get(key) {
      return s3.send(
        new GetObjectCommand({
          Bucket: env.TIGRIS_BUCKET,
          Key: key,
        }),
      );
    },
  };
}
export async function photoCatalog(store) {
  const overrides = new Map(
    (await store.db.many("SELECT * FROM media", [])).map((row) => [
      row.id,
      JSON.parse(row.data),
    ]),
  );
  return [
    ...nurseryPhotos.map((photo) => ({
      ...photo,
      ...overrides.get(photo.id),
    })),
    ...[...overrides.values()].filter(
      (photo) => !nurseryPhotos.some((p) => p.id === photo.id),
    ),
  ];
}
export async function storageRoutes(app, { store, storage, admin }) {
  await photoCatalog(store);
  app.get("/api/photos", async (req, res) =>
    res.json((await photoCatalog(store)).map(({ keys, ...photo }) => photo)),
  );
  app.post(
    "/api/admin/photos",
    admin,
    express.raw({
      type: ["image/jpeg", "image/png", "image/webp"],
      limit: "10mb",
    }),
    async (req, res, next) => {
      try {
        if (!storage)
          throw new StoreError(
            "Tigris storage has not been configured yet.",
            503,
          );
        if (!Buffer.isBuffer(req.body))
          throw new StoreError("Choose a JPEG, PNG or WebP photograph.");
        const photo = await storage.upload(req.body);
        Object.assign(photo, {
          name: "New nursery photograph",
          alt: "A plant photographed at our nursery.",
          reference: `PHOTO-${photo.id.slice(0, 8)}`,
        });
        await store.db.exec("INSERT INTO media(id,data) VALUES($1,$2)", [
          photo.id,
          JSON.stringify(photo),
        ]);
        await store.audit(req.user.id, `photo:${photo.id}:upload`);
        const { keys, ...publicPhoto } = photo;
        res.status(201).json(publicPhoto);
      } catch (e) {
        next(e);
      }
    },
  );
  app.get("/api/media/:id/:width", async (req, res, next) => {
    try {
      if (!storage)
        throw new StoreError("Photo storage is temporarily unavailable.", 503);
      if (!photoWidths.includes(Number(req.params.width)))
        throw new StoreError("Image size not found.", 404);
      const row = await store.db.one("SELECT data FROM media WHERE id=$1", [
        req.params.id,
      ]);
      if (!row) throw new StoreError("Photograph not found.", 404);
      const key = JSON.parse(row.data).keys[req.params.width],
        object = await storage.get(key);
      res.set({
        "Content-Type": "image/webp",
        "Cache-Control": "public,max-age=31536000,immutable",
        "X-Content-Type-Options": "nosniff",
      });
      await pipeline(object.Body, res);
    } catch (e) {
      if (res.headersSent) res.destroy();
      else next(e);
    }
  });
}
