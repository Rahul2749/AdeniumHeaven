import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { nurseryPhotos } from "../data/nurseryPhotos";

const Context = createContext(null);
export const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format((value || 0) / 100);
export const price = (p) => Math.round((p.price * (100 - p.discount)) / 100);
export function navigate(path) {
  window.location.hash = `/${path}`;
}
function readBag() {
  try {
    const b = JSON.parse(localStorage.getItem("adenium-bag") || "[]");
    return Array.isArray(b)
      ? b
          .filter(
            (x) =>
              typeof x.id === "string" &&
              Number.isInteger(x.quantity) &&
              x.quantity > 0 &&
              x.quantity <= 100,
          )
          .slice(0, 50)
      : [];
  } catch {
    return [];
  }
}
export function useCommerce() {
  return useContext(Context);
}
export function CommerceProvider({ children }) {
  const [products, setProducts] = useState([]),
    [photos, setPhotos] = useState(nurseryPhotos),
    [config, setConfig] = useState(null),
    [user, setUser] = useState(null),
    [bag, setBag] = useState(readBag),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);
  const previousBag = useRef(bag);
  useEffect(() => {
    const added = bag.find(
      (item) =>
        item.quantity >
        (previousBag.current.find((old) => old.id === item.id)?.quantity || 0),
    );
    if (added)
      setToast({
        name:
          products.find((product) => product.id === added.id)?.name || "Plant",
        time: Date.now(),
      });
    previousBag.current = bag;
  }, [bag, products]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);
  const api = useCallback(async (path, options = {}) => {
    const response = await fetch(`/api${path}`, {
      ...options,
      credentials: "same-origin",
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
      body:
        options.rawBody ||
        (options.body ? JSON.stringify(options.body) : undefined),
    });
    const data = await response
      .json()
      .catch(() => ({ error: "The shop is temporarily unavailable." }));
    if (!response.ok)
      throw new Error(data.error || "Request failed. Please try again.");
    return data;
  }, []);
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [c, p, u, images] = await Promise.all([
        api("/config"),
        api("/products"),
        api("/me"),
        api("/photos"),
      ]);
      setConfig(c);
      setProducts(p);
      setUser(u);
      setPhotos(images);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    const timer = setTimeout(refresh, 0);
    return () => clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    try {
      localStorage.setItem("adenium-bag", JSON.stringify(bag));
    } catch {
      /* Bag remains usable in memory. */
    }
  }, [bag]);
  const add = useCallback((p) => {
    setBag((previous) => {
      const existing = previous.find((x) => x.id === p.id);
      if (
        Math.min(p.stock, 100) <= (existing?.quantity || 0) ||
        p.type === "enquiry"
      )
        return previous;
      return existing
        ? previous.map((x) =>
            x.id === p.id ? { ...x, quantity: x.quantity + 1 } : x,
          )
        : [...previous, { id: p.id, quantity: 1 }];
    });
  }, []);
  const setQuantity = useCallback(
    (id, quantity) =>
      setBag((previous) =>
        quantity < 1
          ? previous.filter((x) => x.id !== id)
          : previous.map((x) => (x.id === id ? { ...x, quantity } : x)),
      ),
    [],
  );
  const previewSession = useCallback(
    async (role) => {
      const u = await api("/preview/session", {
        method: "POST",
        body: { role },
      });
      setUser(u);
      return u;
    },
    [api],
  );
  const signOut = useCallback(async () => {
    await api("/logout", { method: "POST", body: {} });
    setUser(null);
  }, [api]);
  const value = useMemo(
    () => ({
      products,
      photos,
      photosById: Object.fromEntries(photos.map((photo) => [photo.id, photo])),
      config,
      user,
      bag,
      error,
      loading,
      api,
      refresh,
      add,
      setQuantity,
      setBag,
      previewSession,
      signOut,
      count: bag.reduce((n, x) => n + x.quantity, 0),
    }),
    [
      products,
      photos,
      config,
      user,
      bag,
      error,
      loading,
      api,
      refresh,
      add,
      setQuantity,
      previewSession,
      signOut,
    ],
  );
  return (
    <Context.Provider value={value}>
      {children}
      {toast && (
        <div
          className="cart-toast"
          role="status"
          aria-live="polite"
          key={toast.time}
        >
          <div>
            <strong>Added to cart</strong>
            <span>{toast.name}</span>
          </div>
          <a href="#/cart" onClick={() => setToast(null)}>
            View cart
          </a>
          <button
            type="button"
            aria-label="Dismiss cart notification"
            onClick={() => setToast(null)}
          >
            ×
          </button>
        </div>
      )}
    </Context.Provider>
  );
}
