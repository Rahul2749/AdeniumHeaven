export const initialCrop = {
  rotation: 0,
  shape: "original",
  zoom: 1,
  x: 50,
  y: 50,
};

export function cropPanUpdate(start, point, geometry, frame) {
  // React may apply this update after pointer-up clears the drag ref. Capture
  // the final coordinates now, before returning the queued state updater.
  const overflowX = geometry.rotatedWidth * geometry.scale - geometry.width;
  const overflowY = geometry.rotatedHeight * geometry.scale - geometry.height;
  const clamp = (value) => Math.min(100, Math.max(0, value));
  const x =
    overflowX > 0.1
      ? clamp(
          start.x -
            (((point.x - start.startX) * geometry.width) /
              frame.width /
              overflowX) *
              100,
        )
      : null;
  const y =
    overflowY > 0.1
      ? clamp(
          start.y -
            (((point.y - start.startY) * geometry.height) /
              frame.height /
              overflowY) *
              100,
        )
      : null;
  return (previous) => ({
    ...previous,
    x: x ?? previous.x,
    y: y ?? previous.y,
  });
}

export function cropGeometry(
  width,
  height,
  crop,
  maxEdge = 1440,
  preview = false,
) {
  const rotated = crop.rotation % 2 !== 0;
  const rw = rotated ? height : width;
  const rh = rotated ? width : height;
  const ratio =
    { square: 1, portrait: 3 / 4, landscape: 4 / 3 }[crop.shape] || rw / rh;
  // Export at the source's available resolution; never enlarge a zoomed crop.
  const w = Math.max(
    1,
    Math.round(
      Math.min(
        maxEdge,
        maxEdge * ratio,
        ...(preview ? [] : [rw / crop.zoom, (rh * ratio) / crop.zoom]),
      ),
    ),
  );
  const h = Math.max(1, Math.round(w / ratio));
  const scale = Math.max(w / rw, h / rh) * crop.zoom;
  return {
    width: w,
    height: h,
    scale,
    x: ((w - rw * scale) * crop.x) / 100,
    y: ((h - rh * scale) * crop.y) / 100,
    rotatedWidth: rw,
    rotatedHeight: rh,
  };
}

export function drawCrop(canvas, image, crop, preview = false) {
  const g = cropGeometry(
    image.naturalWidth,
    image.naturalHeight,
    crop,
    preview ? 640 : 1440,
    preview,
  );
  canvas.width = g.width;
  canvas.height = g.height;
  const ctx = canvas.getContext("2d");
  if (!ctx)
    throw new Error(
      "Your browser cannot prepare this photo. Try a different browser.",
    );
  ctx.save();
  ctx.translate(
    g.x + (g.rotatedWidth * g.scale) / 2,
    g.y + (g.rotatedHeight * g.scale) / 2,
  );
  ctx.rotate((crop.rotation * Math.PI) / 2);
  ctx.scale(g.scale, g.scale);
  ctx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
  ctx.restore();
  return g;
}
