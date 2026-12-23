import { useEffect, useRef, useState } from "react";
import { RotateCcw, RotateCw } from "lucide-react";
import { cropGeometry, drawCrop, initialCrop } from "./photoCrop";
import "./PhotoEditor.css";

export default function PhotoEditor({ source, busy, onApply, onCancel }) {
  const canvas = useRef(null),
    drag = useRef(null);
  const [image, setImage] = useState(null),
    [crop, setCrop] = useState(initialCrop),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [preparing, setPreparing] = useState(false);
  useEffect(() => {
    let active = true;
    const url = source.file ? URL.createObjectURL(source.file) : source.src;
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      if (img.naturalWidth * img.naturalHeight > 40000000) {
        setError("Choose a photo smaller than 40 megapixels.");
        setImage(null);
      } else {
        setImage(img);
        setCrop(initialCrop);
        setError("");
      }
      setLoading(false);
    };
    img.onerror = () => {
      if (!active) return;
      setImage(null);
      setError(
        "This photo could not be opened. Choose a JPEG, PNG or WebP photo.",
      );
      setLoading(false);
    };
    img.src = url;
    return () => {
      active = false;
      if (source.file) URL.revokeObjectURL(url);
    };
  }, [source]);
  useEffect(() => {
    if (image && canvas.current) drawCrop(canvas.current, image, crop, true);
  }, [image, crop]);
  const locked = busy || preparing;
  const update = (key, value) =>
    setCrop((previous) => ({ ...previous, [key]: value }));
  const rotate = (direction) =>
    setCrop((previous) => ({
      ...previous,
      rotation: (previous.rotation + direction + 4) % 4,
      x: 50,
      y: 50,
    }));
  const apply = async () => {
    if (!image || locked) return;
    setPreparing(true);
    setError("");
    try {
      const output = document.createElement("canvas");
      drawCrop(output, image, crop);
      const blob = await new Promise((resolve) =>
        output.toBlob(resolve, "image/webp", 0.92),
      );
      if (!blob)
        throw new Error("This photo could not be prepared. Try again.");
      await onApply(blob);
    } catch (e) {
      setError(e.message);
    } finally {
      setPreparing(false);
    }
  };
  const move = (event) => {
    if (!drag.current || !image || locked) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const g = cropGeometry(
      image.naturalWidth,
      image.naturalHeight,
      crop,
      640,
      true,
    );
    const overflowX = g.rotatedWidth * g.scale - g.width;
    const overflowY = g.rotatedHeight * g.scale - g.height;
    const clamp = (v) => Math.min(100, Math.max(0, v));
    setCrop((previous) => ({
      ...previous,
      x:
        overflowX > 0.1
          ? clamp(
              drag.current.x -
                (((event.clientX - drag.current.startX) * g.width) /
                  rect.width /
                  overflowX) *
                  100,
            )
          : previous.x,
      y:
        overflowY > 0.1
          ? clamp(
              drag.current.y -
                (((event.clientY - drag.current.startY) * g.height) /
                  rect.height /
                  overflowY) *
                  100,
            )
          : previous.y,
    }));
  };
  return (
    <section
      className="photo-editor"
      aria-label="Photo crop and rotation editor"
    >
      <div className="photo-editor-heading">
        <h3>Frame your plant</h3>
        <span>Preview</span>
      </div>
      {loading && <p role="status">Opening photo…</p>}
      <div className="photo-editor-frame" hidden={!image}>
        <canvas
          ref={canvas}
          aria-label="Cropped photo preview. Use the alignment controls below to adjust the frame."
          onPointerDown={(event) => {
            if (locked || !image) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = {
              startX: event.clientX,
              startY: event.clientY,
              x: crop.x,
              y: crop.y,
            };
          }}
          onPointerMove={move}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        />
      </div>
      <fieldset disabled={locked || !image} className="photo-editor-controls">
        <legend className="sr-only">Photo adjustments</legend>
        <label>
          Crop shape
          <select
            value={crop.shape}
            onChange={(e) => update("shape", e.target.value)}
          >
            <option value="original">Original proportions</option>
            <option value="square">Square · product cards</option>
            <option value="portrait">Portrait · 3:4</option>
            <option value="landscape">Landscape · 4:3</option>
          </select>
        </label>
        <div className="photo-editor-rotate">
          <button
            className="shop-secondary"
            type="button"
            onClick={() => rotate(-1)}
          >
            <RotateCcw size={16} aria-hidden="true" /> Rotate left
          </button>
          <button
            className="shop-secondary"
            type="button"
            onClick={() => rotate(1)}
          >
            <RotateCw size={16} aria-hidden="true" /> Rotate right
          </button>
        </div>
        <label>
          Zoom <output>{crop.zoom.toFixed(2)}×</output>
          <input
            type="range"
            aria-label="Zoom"
            min="1"
            max="3"
            step="0.01"
            value={crop.zoom}
            onChange={(e) => update("zoom", Number(e.target.value))}
          />
        </label>
        <label>
          Horizontal alignment <output>{Math.round(crop.x)}%</output>
          <input
            type="range"
            aria-label="Horizontal alignment"
            min="0"
            max="100"
            step="1"
            value={crop.x}
            onChange={(e) => update("x", Number(e.target.value))}
          />
        </label>
        <label>
          Vertical alignment <output>{Math.round(crop.y)}%</output>
          <input
            type="range"
            aria-label="Vertical alignment"
            min="0"
            max="100"
            step="1"
            value={crop.y}
            onChange={(e) => update("y", Number(e.target.value))}
          />
        </label>
        <p className="shop-note">
          Drag the photo or use the sliders to position it. Zoom in to make room
          for alignment.
        </p>
        <button
          type="button"
          className="shop-link"
          onClick={() => setCrop(initialCrop)}
        >
          Reset adjustments
        </button>
      </fieldset>
      {error && (
        <p role="alert" className="shop-error">
          {error}
        </p>
      )}
      <div className="photo-editor-actions">
        <button
          type="button"
          className="shop-primary"
          disabled={locked || !image || loading}
          onClick={apply}
        >
          {locked ? "Preparing photo…" : "Use this photo"}
        </button>
        <button
          type="button"
          className="shop-secondary"
          disabled={locked}
          onClick={onCancel}
        >
          Cancel adjustment
        </button>
      </div>
    </section>
  );
}
