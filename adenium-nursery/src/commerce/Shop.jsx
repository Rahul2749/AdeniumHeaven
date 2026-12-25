import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Minus,
  Plus,
  ShoppingBag,
} from "lucide-react";
import { money, navigate, price, useCommerce } from "./CommerceContext";
import { nurseryPhotoById, photoEnquiryUrl } from "../data/nurseryPhotos";
import NurseryPhoto from "../components/NurseryPhoto";
import "./Shop.css";
import PlantCard from "./PlantCard";
import Community, { CommunityInbox } from "./Community";
import { openPayment } from "./PaymentCheckout";
import { productNumbers } from "./productNumbers";
import PhotoEditor from "./PhotoEditor";
import { policyDrafts } from "./policyDrafts";

const typeLabel = {
  exact: "Exact plant",
  batch: "Batch listing",
  enquiry: "Nursery photograph",
};
function settleBag(order, setBag) {
  const key = `adenium-settled:${order.id}`;
  if (!sessionStorage.getItem(`adenium-cart-for:${order.id}`)) return;
  if (sessionStorage.getItem(key)) return;
  sessionStorage.setItem(key, "1");
  setBag((previous) =>
    previous.flatMap((x) => {
      const item = order.items.find((i) => i.id === x.id),
        quantity = x.quantity - (item?.quantity || 0);
      return quantity > 0 ? [{ ...x, quantity }] : [];
    }),
  );
}
const blankAddress = {
  email: "",
  name: "",
  mobile: "",
  address: "",
  city: "",
  state: "",
  pin: "",
};
function Photo({ product, className = "" }) {
  const { photosById } = useCommerce();
  return (
    <NurseryPhoto
      photo={photosById[product.photoId]}
      className={className}
      fit={
        product.type === "exact" || photosById[product.photoId]?.wholePlant
          ? "contain"
          : "cover"
      }
    />
  );
}
function ErrorMessage({ error }) {
  return error ? (
    <p className="shop-error" role="alert">
      {error}
    </p>
  ) : null;
}
function Intro({ eyebrow, title, children }) {
  return (
    <div className="shop-intro">
      <div>
        <p className="shop-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
      </div>
      {children}
    </div>
  );
}
function Product({ id }) {
  const communityRef = useRef(null);
  const { products, add, bag, photosById } = useCommerce(),
    p = products.find((x) => x.id === id);
  if (!p) return <Empty title="This plant is not available." />;
  const quantity = bag.find((x) => x.id === p.id)?.quantity || 0;
  return (
    <>
      <div className="shop-product">
        <div className="shop-product-photo">
          <Photo product={p} />
          <div className="shop-photo-caption">
            <span>TUMSAR / OUR NURSERY</span>
            <span>{p.reference}</span>
          </div>
        </div>
        <section className="shop-product-copy">
          <a className="shop-back" href="#/shop">
            <ArrowLeft size={14} /> Back to collection
          </a>
          <p className="shop-eyebrow">
            {typeLabel[p.type]} / {p.reference}
          </p>
          <h1>{p.name}</h1>
          {p.type !== "enquiry" && (
            <div>
              <p className="shop-price">
                {money(price(p))}{" "}
                {p.discount > 0 && <del>{money(p.price)}</del>}
              </p>
              <p className="shop-stock">
                {p.stock > 0
                  ? `${p.stock} available${p.discount ? ` · ${p.discount}% off` : ""}`
                  : "Out of stock"}
              </p>
            </div>
          )}
          <div className="shop-product-purchase">
            {p.type === "enquiry" ? (
              <a
                className="shop-primary"
                target="_blank"
                rel="noopener noreferrer"
                href={photoEnquiryUrl({
                  ...photosById[p.photoId],
                  name: p.name,
                  reference: p.reference,
                })}
              >
                Enquire about this plant <ArrowUpRight size={18} />
              </a>
            ) : (
              <button
                className="shop-primary"
                disabled={!p.stock || quantity >= Math.min(p.stock, 100)}
                onClick={() => {
                  add(p);
                }}
              >
                {!p.stock
                  ? "Out of stock"
                  : quantity >= Math.min(p.stock, 100)
                    ? "Already in your bag"
                    : "Add to bag"}{" "}
                <Plus size={18} />
              </button>
            )}
            <div className="shop-product-links">
              {p.type !== "enquiry" && (
                <a className="shop-link" href="#/cart">
                  View your bag →
                </a>
              )}
              <button
                type="button"
                className="shop-link"
                onClick={() =>
                  communityRef.current?.scrollIntoView({ block: "start" })
                }
              >
                Reviews & questions ↓
              </button>
            </div>
          </div>
          <p className="shop-product-description">{p.description}</p>
          {p.type !== "enquiry" && (
            <dl className="shop-specs">
              <div>
                <dt>Plant size</dt>
                <dd>{p.size}</dd>
              </div>
              <div>
                <dt>Ships as</dt>
                <dd>{p.shipsAs}</dd>
              </div>
              <div>
                <dt>Delivery</dt>
                <dd>
                  {p.deliveryCharge == null
                    ? "Calculated at checkout"
                    : `${money(p.deliveryCharge)} once per order for this listing`}
                </dd>
              </div>
            </dl>
          )}
          <p className="shop-note shop-product-disclosure">
            {p.type === "exact"
              ? "You receive the exact plant pictured."
              : p.type === "batch"
                ? "This photograph shows a representative bloom. Plant shape and flowers vary. Flowering on delivery is not guaranteed."
                : "Names describe the photographed plant. Contact us to confirm the variety, price and availability."}
          </p>
        </section>
      </div>
      <div ref={communityRef} className="shop-page shop-product-community">
        <Community productId={p.id} productName={p.name} />
      </div>
    </>
  );
}
function Catalog() {
  const { products, photosById } = useCommerce(),
    [filter, setFilter] = useState("all");
  const visible = products.filter(
    (p) =>
      filter === "all" ||
      (filter === "available"
        ? p.type !== "enquiry" && p.stock > 0
        : p.type === "exact"),
  );
  return (
    <section className="shop-page shop-catalog">
      <Intro eyebrow="Grown in Tumsar" title="Shop the nursery." />
      <div className="shop-filter" aria-label="Filter plants">
        {[
          ["all", "All plants"],
          ["available", "Available to buy"],
          ["exact", "Exact specimens"],
        ].map(([value, label]) => (
          <button
            key={value}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="shop-grid">
        {visible.map((p) => (
          <PlantCard key={p.id} product={p} photo={photosById[p.photoId]} />
        ))}
      </div>
      {!visible.length && (
        <p className="shop-note">
          There are no plants in this selection right now.
        </p>
      )}
    </section>
  );
}
function Empty({
  title = "A little room for something remarkable.",
  children,
}) {
  return (
    <div className="shop-empty">
      <ShoppingBag size={26} />
      <h1>{title}</h1>
      {children}
      <a href="#/shop" className="shop-primary">
        Explore the plants <ArrowUpRight size={18} />
      </a>
    </div>
  );
}
function Summary({ quote, children }) {
  return (
    <aside className="shop-summary">
      <h2>Your selection</h2>
      {quote.items.map((item) => (
        <div className="shop-summary-row" key={item.id}>
          <span>
            {item.name} × {item.quantity}
            {item.deliveryCharge != null && (
              <small className="shop-item-delivery">
                Delivery: {money(item.deliveryCharge)} for this listing
              </small>
            )}
          </span>
          <span>{money(item.unit * item.quantity)}</span>
        </div>
      ))}
      <div className="shop-summary-row">
        <span>Plants</span>
        <span>{money(quote.subtotal)}</span>
      </div>
      <div className="shop-summary-row">
        <span>Shipping</span>
        <span>{money(quote.shipping)}</span>
      </div>
      <div className="shop-summary-row shop-total">
        <span>Total</span>
        <span>{money(quote.total)}</span>
      </div>
      <p className="shop-note">{quote.dispatch}</p>
      {children}
    </aside>
  );
}
function PendingOrderNotice() {
  const { api, refresh } = useCommerce();
  const [pending, setPending] = useState(null);
  useEffect(() => {
    let active = true;
    let timer;
    let attempt;
    try {
      attempt = JSON.parse(
        sessionStorage.getItem("adenium-checkout") || "null",
      );
    } catch {
      return;
    }
    if (!attempt) return;
    api("/checkout/recover", { method: "POST", body: attempt })
      .then((order) => {
        if (!active || !order) return;
        sessionStorage.setItem(`adenium-order:${order.id}`, attempt.token);
        sessionStorage.setItem(
          `adenium-cart-for:${order.id}`,
          attempt.fingerprint,
        );
        localStorage.setItem("adenium-last-order", order.id);
        if (order.paymentStatus === "pending") {
          setPending(order);
          timer = setTimeout(
            () => {
              if (active) {
                setPending(null);
                refresh();
              }
            },
            Math.max(1000, Math.min(15 * 60000, order.expires - Date.now())) +
              500,
          );
        } else if (order.paymentStatus === "expired") {
          sessionStorage.removeItem("adenium-checkout");
          refresh();
        } else setPending(order);
      })
      .catch(() => {});
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [api, refresh]);
  return pending ? (
    <div className="shop-pending-notice">
      <p>
        {pending.paymentStatus === "pending"
          ? `Your plants are reserved until ${new Date(pending.expires).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}. Continue this order to retry payment.`
          : "Check your saved order before placing another order."}
      </p>
      <a className="shop-link" href={`#/order/${pending.id}`}>
        Continue saved order →
      </a>
    </div>
  ) : null;
}
function Cart() {
  const { bag, products, setQuantity } = useCommerce();
  if (!bag.length)
    return (
      <Empty>
        <PendingOrderNotice />
        <p>Your bag is empty.</p>
      </Empty>
    );
  const selected = bag.map((item) => ({
      ...item,
      product: products.find((p) => p.id === item.id),
    })),
    subtotal = selected.reduce(
      (n, x) => n + (x.product ? price(x.product) * x.quantity : 0),
      0,
    );
  const invalid = selected.some(
    (x) =>
      !x.product ||
      x.product.type === "enquiry" ||
      x.quantity > x.product.stock,
  );
  return (
    <section className="shop-page">
      <Intro eyebrow="Your selection" title="The bag.">
        <a className="shop-link" href="#/shop">
          Continue exploring
        </a>
      </Intro>
      <PendingOrderNotice />
      <div className="shop-split">
        <div>
          {selected.map(({ id, quantity, product: p }) => (
            <article className="shop-bag-item" key={id}>
              {p && (
                <a href={`#/plant/${id}`}>
                  <Photo product={p} />
                </a>
              )}
              <div>
                <p className="shop-eyebrow">
                  {p?.reference} · {typeLabel[p?.type]}
                </p>
                <h2>{p?.name || "Plant unavailable"}</h2>
                {p && <p>{money(price(p) * quantity)}</p>}
                {(!p || quantity > p.stock || p.type === "enquiry") && (
                  <p className="shop-error">
                    Availability changed. Update or remove this item.
                  </p>
                )}
                <div className="shop-bag-actions">
                  <div className="shop-quantity">
                    <button
                      aria-label={`Decrease ${p?.name || "plant"} quantity`}
                      onClick={() => setQuantity(id, quantity - 1)}
                    >
                      <Minus size={14} />
                    </button>
                    <span>{quantity}</span>
                    <button
                      aria-label={`Increase ${p?.name || "plant"} quantity`}
                      disabled={!p || quantity >= p.stock || quantity >= 100}
                      onClick={() => setQuantity(id, quantity + 1)}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  <button
                    className="shop-link"
                    onClick={() => setQuantity(id, 0)}
                  >
                    Remove
                  </button>
                </div>
              </div>
            </article>
          ))}
          <p className="shop-note">
            Adding a plant to your bag does not reserve it. We recheck stock and
            prices before payment.
          </p>
        </div>
        <aside className="shop-summary">
          <h2>A thoughtful selection.</h2>
          <div className="shop-summary-row shop-total">
            <span>Plants</span>
            <span>{money(subtotal)}</span>
          </div>
          <p className="shop-note">
            Shipping is calculated using your delivery PIN code.
          </p>
          <button
            className="shop-primary"
            disabled={invalid}
            onClick={() => navigate("checkout")}
          >
            Continue to delivery <ArrowUpRight size={18} />
          </button>
        </aside>
      </div>
    </section>
  );
}
function DeliveryForm({ value, onChange, children }) {
  return (
    <>
      <div className="shop-form-grid">
        {Object.keys(blankAddress).map((key) => (
          <label
            key={key}
            className={
              ["email", "address"].includes(key) ? "shop-span-two" : ""
            }
          >
            <span>
              {
                {
                  email: "Email address",
                  name: "Full name",
                  mobile: "Mobile number",
                  address: "Street address",
                  city: "City",
                  state: "State",
                  pin: "PIN code",
                }[key]
              }
              <span aria-hidden="true" className="shop-required">
                {" "}
                *
              </span>
            </span>
            <input
              name={key}
              type={key === "email" ? "email" : "text"}
              required
              maxLength={250}
              autoComplete={
                {
                  email: "email",
                  name: "name",
                  mobile: "tel-national",
                  address: "street-address",
                  city: "address-level2",
                  state: "address-level1",
                  pin: "postal-code",
                }[key]
              }
              inputMode={
                ["mobile", "pin"].includes(key) ? "numeric" : undefined
              }
              pattern={
                key === "mobile"
                  ? "[6-9][0-9]{9}"
                  : key === "pin"
                    ? "[1-9][0-9]{5}"
                    : key === "email"
                      ? String.raw`[^\s@]+@[^\s@]+\.[^\s@]+`
                      : String.raw`.*\S.*`
              }
              value={value[key]}
              onChange={(e) => onChange({ ...value, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      {children}
    </>
  );
}
function Checkout() {
  const { api, bag, user, config, refresh } = useCommerce(),
    [address, setAddress] = useState({
      ...blankAddress,
      email: user?.email || "",
    }),
    [recoveryKey, setRecoveryKey] = useState(0),
    [quote, setQuote] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [saveAddress, setSaveAddress] = useState(false),
    [accepted, setAccepted] = useState(false),
    [selectedProvider, setProvider] = useState(
      config.paymentProviders?.find((option) => option.enabled)?.id || "",
    );
  const provider =
    config.paymentProviders?.find(
      (option) => option.id === selectedProvider && option.enabled,
    )?.id ||
    config.paymentProviders?.find((option) => option.enabled)?.id ||
    "";
  const providerAvailable = config.paymentProviders?.some(
    (option) => option.id === provider && option.enabled,
  );
  useEffect(() => {
    if (user)
      api("/address")
        .then((a) => {
          if (a)
            setAddress((draft) =>
              Object.fromEntries(
                Object.keys(blankAddress).map((key) => [
                  key,
                  draft[key] || a[key] || "",
                ]),
              ),
            );
        })
        .catch(() => {});
  }, [user, api]);
  if (!bag.length) return <Empty title="Your bag is empty." />;
  const review = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (await resumeCheckout()) return;
      setQuote(
        await api("/quote", {
          method: "POST",
          body: { items: bag, pin: address.pin },
        }),
      );
    } catch (e) {
      setError(e.message);
      setRecoveryKey((key) => key + 1);
      await refresh();
    } finally {
      setBusy(false);
    }
  };
  const resumeCheckout = async () => {
    let saved;
    try {
      saved = JSON.parse(sessionStorage.getItem("adenium-checkout") || "null");
    } catch {
      sessionStorage.removeItem("adenium-checkout");
    }
    if (!saved) return false;
    const order = await api("/checkout/recover", {
      method: "POST",
      body: saved,
    });
    if (!order || order.paymentStatus === "expired") {
      sessionStorage.removeItem("adenium-checkout");
      return false;
    }
    sessionStorage.setItem(`adenium-order:${order.id}`, saved.token);
    sessionStorage.setItem(`adenium-cart-for:${order.id}`, saved.fingerprint);
    navigate(`order/${order.id}`);
    return true;
  };
  const pay = async () => {
    if (!providerAvailable || busy || !accepted) return;
    setBusy(true);
    setError("");
    try {
      if (await resumeCheckout()) return;
      const fresh = await api("/quote", {
        method: "POST",
        body: { items: bag, pin: address.pin },
      });
      if (fresh.quoteHash !== quote.quoteHash) {
        setQuote(fresh);
        setAccepted(false);
        throw new Error(
          "The total changed. Review it and accept the updated order before paying.",
        );
      }
      let attempt;
      const fingerprint = JSON.stringify({ bag, address });
      try {
        attempt = JSON.parse(
          sessionStorage.getItem("adenium-checkout") || "null",
        );
      } catch {
        /* Create a new attempt. */
      }
      if (!attempt || attempt.fingerprint !== fingerprint)
        attempt = {
          fingerprint,
          requestKey: crypto.randomUUID(),
          token: crypto.randomUUID() + crypto.randomUUID(),
        };
      sessionStorage.setItem("adenium-checkout", JSON.stringify(attempt));
      if (saveAddress && user)
        await api("/address", { method: "PUT", body: address });
      const result = await api("/checkout", {
        method: "POST",
        body: {
          items: bag,
          address,
          quoteHash: quote.quoteHash,
          ...attempt,
          termsAccepted: accepted,
          provider,
        },
      });
      sessionStorage.setItem(`adenium-order:${result.order.id}`, attempt.token);
      sessionStorage.setItem(
        `adenium-cart-for:${result.order.id}`,
        fingerprint,
      );
      // Persist a private tracking link before opening the external payment window.
      localStorage.setItem("adenium-last-order", result.order.id);
      if (result.preview) {
        navigate(`order/${result.order.id}`);
        return;
      }
      await openPayment(result.checkout);
    } catch (e) {
      setError(e.message);
      setQuote(null);
      setAccepted(false);
      setRecoveryKey((key) => key + 1);
      await refresh();
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="shop-page">
      <p className="shop-steps">
        BAG / <strong>DELIVERY</strong> / PAYMENT
      </p>
      <Intro eyebrow="Checkout" title="A good journey home.">
        <a className="shop-link" href="#/cart">
          ← Back to bag
        </a>
      </Intro>
      <div className="shop-split">
        <div>
          {!quote ? (
            <form onSubmit={review}>
              <PendingOrderNotice key={recoveryKey} />
              <p className="shop-note">
                All delivery fields marked * are required.
              </p>
              <p>
                {user ? (
                  "Your delivery details."
                ) : (
                  <>
                    Continue as a guest, or{" "}
                    <a href="#/account" className="shop-link">
                      sign in
                    </a>{" "}
                    to use a saved address.
                  </>
                )}
              </p>
              <DeliveryForm value={address} onChange={setAddress} />
              {user && (
                <label className="shop-check">
                  <input
                    type="checkbox"
                    checked={saveAddress}
                    onChange={(e) => setSaveAddress(e.target.checked)}
                  />{" "}
                  Save this address to my account
                </label>
              )}
              <ErrorMessage error={error} />
              <button className="shop-primary" disabled={busy}>
                {busy ? "Checking delivery…" : "Review order"}{" "}
                <ArrowUpRight size={18} />
              </button>
            </form>
          ) : (
            <>
              <h2>Ready for its new home.</h2>
              <p className="shop-address">
                {address.name}
                <br />
                {address.address}
                <br />
                {address.city}, {address.state} {address.pin}
                <br />
                {address.mobile}
                <br />
                {address.email}
              </p>
              <button
                className="shop-link"
                onClick={() => {
                  setQuote(null);
                  setAccepted(false);
                  setError("");
                }}
              >
                Edit delivery details
              </button>
              <p className="shop-note">
                {config.preview
                  ? "Local preview: payment is simulated. Please use fictional contact and delivery details."
                  : "Your chosen provider opens a secure payment page. We confirm your order after verifying payment."}
              </p>
              <fieldset className="shop-payment-options">
                <legend>Pay securely with</legend>
                {(config.paymentProviders || [])
                  .filter((option) => option.enabled)
                  .map((option) => (
                    <label
                      key={option.id}
                      className={`shop-check${option.enabled ? "" : " shop-payment-disabled"}`}
                    >
                      <input
                        type="radio"
                        name="payment-provider"
                        disabled={!option.enabled || busy}
                        checked={provider === option.id}
                        onChange={() => setProvider(option.id)}
                      />
                      <span>{option.name}</span>
                    </label>
                  ))}
              </fieldset>
              <label className="shop-check">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(e) => setAccepted(e.target.checked)}
                />
                <span>
                  I agree to the{" "}
                  <a href="#/policy/terms" target="_blank">
                    terms
                  </a>
                  ,{" "}
                  <a href="#/policy/shipping" target="_blank">
                    shipping
                  </a>{" "}
                  and{" "}
                  <a href="#/policy/returns" target="_blank">
                    cancellation & damage policy
                  </a>
                  .
                </span>
              </label>
              <ErrorMessage error={error} />
              <button
                className="shop-primary"
                disabled={
                  !accepted ||
                  busy ||
                  !config.paymentsReady ||
                  !providerAvailable
                }
                onClick={pay}
              >
                {busy
                  ? "Preparing checkout…"
                  : config.preview
                    ? "Create sample order"
                    : `Pay ${money(quote.total)}`}{" "}
                <ArrowUpRight size={18} />
              </button>
              {!config.paymentsReady && (
                <p className="shop-note">
                  Payments are being configured. Please enquire with the
                  nursery.
                </p>
              )}
            </>
          )}
        </div>
        {quote ? (
          <Summary quote={quote} />
        ) : (
          <aside className="shop-summary">
            <h2>Delivery, with care.</h2>
            <p className="shop-note">
              Enter your PIN code to check delivery coverage and see your final
              total.
            </p>
            <a className="shop-link" href="#/policy/shipping">
              Shipping information →
            </a>
          </aside>
        )}
      </div>
    </section>
  );
}
function Order({ id }) {
  const { api, config, setBag, refresh } = useCommerce(),
    [order, setOrder] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const access = new URLSearchParams(
    window.location.hash.split("?")[1] || "",
  ).get("access");
  const headers = {
    "x-order-token":
      access || sessionStorage.getItem(`adenium-order:${id}`) || "",
  };
  const load = async () => {
    setBusy(true);
    setError("");
    try {
      let o;
      try {
        o = await api(`/orders/${id}/reconcile`, {
          method: "POST",
          headers,
          body: {},
        });
      } catch (failure) {
        // The saved order remains readable during a gateway outage.
        o = await api(`/orders/${id}`, { headers });
        setError(
          `${failure.message} Showing the saved order. Payment status could not be verified.`,
        );
      }
      setOrder(o);
      if (o.paymentStatus !== "pending") {
        const saved = sessionStorage.getItem("adenium-checkout");
        if (saved && JSON.parse(saved).token === headers["x-order-token"])
          sessionStorage.removeItem("adenium-checkout");
      }
      if (["paid", "refund_required", "refunded"].includes(o.paymentStatus))
        settleBag(o, setBag);
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (access) {
      sessionStorage.setItem(`adenium-order:${id}`, access);
      history.replaceState(null, "", `#/order/${id}`);
    }
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const simulate = async () => {
    setBusy(true);
    try {
      const o = await api(`/orders/${id}/preview-payment`, {
        method: "POST",
        headers,
        body: {},
      });
      setOrder(o);
      settleBag(o, setBag);
      sessionStorage.removeItem("adenium-checkout");
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const retry = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await api(`/orders/${id}/payment-session`, {
        method: "POST",
        headers,
        body: {},
      });
      setOrder(result.order);
      if (result.checkout) await openPayment(result.checkout);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="shop-page">
      <ErrorMessage error={error} />
      {!order ? (
        error ? (
          <div className="shop-actions">
            <button className="shop-secondary" disabled={busy} onClick={load}>
              Retry order lookup
            </button>
            <a className="shop-link" href="#/cart">
              Back to bag →
            </a>
          </div>
        ) : (
          <p>Loading your order…</p>
        )
      ) : (
        <>
          <Intro
            eyebrow={`Order / ${order.id.slice(0, 8).toUpperCase()}`}
            title={
              order.paymentStatus === "paid" ? (
                <>
                  A new chapter
                  <br />
                  for your collection.
                </>
              ) : order.paymentStatus === "refunded" ? (
                "Refund processed."
              ) : order.paymentStatus === "refund_required" ? (
                "Your payment needs attention."
              ) : (
                "Your order is saved."
              )
            }
          />
          <div className="shop-split">
            <div>
              <p className="shop-order-status">
                <Check size={18} />{" "}
                {
                  {
                    paid: "Payment confirmed",
                    pending: "Awaiting payment verification",
                    expired: "Reservation expired",
                    refund_pending: "Refund processing",
                    refunded: "Full refund processed",
                    refund_required:
                      "Payment received — nursery resolution required",
                  }[order.paymentStatus]
                }
              </p>
              <p className="shop-note">
                {config.preview
                  ? "Sample order only. No payment has been collected."
                  : order.paymentStatus === "expired"
                    ? "This stock hold has ended. Check payment status before starting another order. Any late payment will be reviewed."
                    : "Payment and shipping updates appear here. Keep this private order link or sign in with the order email."}
              </p>
              {order.paymentStatus === "pending" && (
                <p className="shop-note">
                  Stock is held until{" "}
                  {new Date(order.expires).toLocaleTimeString("en-IN", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  . Check payment status before starting a new order.
                </p>
              )}
              {order.paymentStatus === "paid" && (
                <ol className="shop-timeline">
                  {["unfulfilled", "packing", "shipped", "delivered"].map(
                    (state, i) => (
                      <li
                        key={state}
                        className={
                          [
                            "unfulfilled",
                            "packing",
                            "shipped",
                            "delivered",
                          ].indexOf(order.fulfillment) >= i
                            ? "done"
                            : ""
                        }
                      >
                        {
                          ["Confirmed", "Preparing", "Dispatched", "Delivered"][
                            i
                          ]
                        }
                      </li>
                    ),
                  )}
                </ol>
              )}
              {order.tracking && (
                <p className="shop-note">
                  {order.tracking.courier} · Tracking number:{" "}
                  {order.tracking.number}
                </p>
              )}
              {order.items.map((item) => (
                <article className="shop-bag-item" key={item.id}>
                  <Photo product={item} />
                  <div>
                    <p className="shop-eyebrow">
                      {item.reference} · {typeLabel[item.type]}
                    </p>
                    <h2>{item.name}</h2>
                    <p>
                      Quantity {item.quantity} · {money(item.unit)}
                    </p>
                    <p className="shop-note">
                      {item.size} · {item.shipsAs}
                    </p>
                  </div>
                </article>
              ))}
              <ErrorMessage error={null} />
              <div className="shop-actions">
                {config.preview && order.paymentStatus === "pending" && (
                  <button
                    className="shop-primary"
                    disabled={busy}
                    onClick={simulate}
                  >
                    Simulate successful payment →
                  </button>
                )}
                {!config.preview &&
                  order.paymentStatus === "pending" &&
                  order.gatewayId &&
                  !order.gatewayId.startsWith("creating:") && (
                    <button
                      className="shop-primary"
                      disabled={busy}
                      onClick={retry}
                    >
                      Continue payment →
                    </button>
                  )}
                <button
                  className="shop-secondary"
                  onClick={load}
                  disabled={busy}
                >
                  Refresh payment status
                </button>
              </div>
              {order.paymentStatus === "expired" && (
                <a className="shop-link" href="#/cart">
                  Return to your bag →
                </a>
              )}
              <a className="shop-link" href="#/account">
                My account & orders →
              </a>
            </div>
            <Summary quote={order} />
          </div>
        </>
      )}
    </section>
  );
}

function Account() {
  const { user, config, api, refresh, previewSession, signOut } = useCommerce(),
    [email, setEmail] = useState(""),
    [code, setCode] = useState(""),
    [sent, setSent] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [orders, setOrders] = useState([]),
    [address, setAddress] = useState(blankAddress),
    [message, setMessage] = useState(""),
    [addressOpen, setAddressOpen] = useState(false);
  useEffect(() => {
    if (user)
      Promise.all([api("/orders"), api("/address")])
        .then(([o, a]) => {
          setOrders(o);
          if (a) setAddress(a);
        })
        .catch((e) => setError(e.message));
  }, [user, api]);
  const login = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api(sent ? "/auth/verify-code" : "/auth/request-code", {
        method: "POST",
        body: { email, code },
      });
      if (!sent) setSent(true);
      else await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const lastOrder = localStorage.getItem("adenium-last-order");
  if (!user)
    return (
      <div className="shop-account">
        <div className="shop-account-image">
          <NurseryPhoto photo={nurseryPhotoById["crimson-rose-double"]} />
        </div>
        <section className="shop-account-copy">
          <p className="shop-eyebrow">A space for your collection</p>
          <h1>
            Welcome
            <br />
            back.
          </h1>
          <p>Your orders, delivery updates and saved details, together.</p>
          {config.preview ? (
            <>
              <p className="shop-note">
                Local preview: open a sample account. No email is sent.
              </p>
              <button
                className="shop-primary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await previewSession("customer");
                  } catch (e) {
                    setError(e.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Open preview account →
              </button>
            </>
          ) : (
            <form onSubmit={login}>
              <label>
                Email address
                <input
                  type="email"
                  value={email}
                  disabled={sent}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </label>
              {sent && (
                <label>
                  Code from your email
                  <input
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                  />
                </label>
              )}
              <button
                className="shop-primary"
                disabled={busy || !config.accountsReady}
              >
                {busy
                  ? "Please wait…"
                  : sent
                    ? "Verify & sign in"
                    : "Send sign-in code"}{" "}
                →
              </button>
              {sent && (
                <button
                  className="shop-link"
                  type="button"
                  onClick={() => {
                    setSent(false);
                    setCode("");
                  }}
                >
                  Use a different email or request another code
                </button>
              )}
            </form>
          )}
          <ErrorMessage error={error} />
          {!config.accountsReady && (
            <p className="shop-note">
              Customer sign-in will open soon. You can browse and enquire in the
              meantime.
            </p>
          )}
          {lastOrder && (
            <a className="shop-link" href={`#/order/${lastOrder}`}>
              Return to your recent order →
            </a>
          )}
          <a className="shop-link" href="#/cart">
            Continue as a guest →
          </a>
        </section>
      </div>
    );
  return (
    <section className="shop-page">
      <Intro eyebrow={user.email} title="Your growing collection.">
        <button
          className="shop-link"
          onClick={async () => {
            await signOut();
            setOrders([]);
          }}
        >
          Sign out
        </button>
      </Intro>
      <ErrorMessage error={error} />
      <div className="shop-split">
        <div>
          <h2>My orders</h2>
          {orders.length ? (
            orders.map((o) => (
              <a className="shop-order-row" href={`#/order/${o.id}`} key={o.id}>
                <div>
                  <p className="shop-eyebrow">
                    {o.id.slice(0, 8).toUpperCase()} /{" "}
                    {new Date(o.created).toLocaleDateString("en-IN")}
                  </p>
                  <p>{o.items.map((i) => i.name).join(", ")}</p>
                  <span className="shop-note">
                    {o.paymentStatus.replaceAll("_", " ")} · {o.fulfillment}
                  </span>
                </div>
                <span>{money(o.total)} ↗</span>
              </a>
            ))
          ) : (
            <p className="shop-note">
              Orders placed with this verified email will appear here.
            </p>
          )}
          {lastOrder && !orders.some((o) => o.id === lastOrder) && (
            <a className="shop-link" href={`#/order/${lastOrder}`}>
              View recent guest order →
            </a>
          )}
        </div>
        <div className="shop-summary">
          <h2>Delivery address</h2>
          <button
            className="shop-link"
            onClick={() => setAddressOpen(!addressOpen)}
          >
            {addressOpen ? "Close editor" : "Edit saved address"}
          </button>
          {addressOpen ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  await api("/address", { method: "PUT", body: address });
                  setMessage("Address saved.");
                  setError("");
                } catch (e) {
                  setError(e.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <DeliveryForm value={address} onChange={setAddress} />
              <button className="shop-primary" disabled={busy}>
                Save address
              </button>
              <p role="status">{message}</p>
            </form>
          ) : (
            <p className="shop-note">
              {address.address
                ? `${address.address}, ${address.city}, ${address.pin}`
                : "Save an address to make your next checkout easier."}
            </p>
          )}
          {user.admin && (
            <a href="#/admin" className="shop-link">
              Open nursery desk →
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

function Admin() {
  const { user, config, api, previewSession, refresh } = useCommerce(),
    [tab, setTab] = useState("plants"),
    [products, setProducts] = useState([]),
    [orders, setOrders] = useState([]),
    [settings, setSettings] = useState(config.settings),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [health, setHealth] = useState(null),
    [editing, setEditing] = useState(null),
    [refundId, setRefundId] = useState(null),
    [factor, setFactor] = useState(null),
    [qr, setQr] = useState(""),
    [otp, setOtp] = useState(""),
    [tracking, setTracking] = useState({});
  const mfaReady = config.preview || user?.aal === "aal2";
  const load = async () => {
    try {
      const [p, o, h] = await Promise.all([
        api("/admin/products"),
        api("/admin/orders"),
        api("/admin/health"),
      ]);
      setProducts(p);
      setOrders(o);
      setHealth(h);
      setError("");
    } catch (e) {
      setError(e.message);
    }
  };
  useEffect(() => {
    if (user?.admin && mfaReady) {
      const timer = setTimeout(load, 0);
      return () => clearTimeout(timer);
    }
  }, [user, mfaReady]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (fn, msg) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      setMessage(msg);
      await load();
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const beginMfa = async () => {
    setBusy(true);
    try {
      const result = await api("/auth/mfa/setup", { method: "POST", body: {} });
      setFactor(true);
      setQr(result.qr || "");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  if (!user?.admin)
    return (
      <section className="shop-page">
        <Intro eyebrow="Owner access" title="Nursery desk." />
        <p className="shop-note">
          Manage your plants, prices, stock and customer orders.
        </p>
        {config.preview ? (
          <button
            className="shop-primary"
            onClick={() =>
              run(
                () => previewSession("admin"),
                "Preview owner session opened.",
              )
            }
            disabled={busy}
          >
            Open local preview admin →
          </button>
        ) : (
          <a className="shop-primary" href="#/account">
            Sign in with the owner account →
          </a>
        )}
        <ErrorMessage error={error} />
      </section>
    );
  if (!mfaReady)
    return (
      <section className="shop-page shop-mfa">
        <Intro eyebrow="Owner security" title="Verify your authenticator." />
        {!factor ? (
          <button className="shop-primary" disabled={busy} onClick={beginMfa}>
            Set up or verify authenticator →
          </button>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await api("/auth/mfa/verify", {
                  method: "POST",
                  body: { code: otp },
                });
                await refresh();
              } catch (e) {
                setError(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {qr && (
              <>
                <p>Scan with your authenticator app, then enter its code.</p>
                <img
                  className="shop-qr"
                  src={qr}
                  alt="Authenticator enrolment QR code"
                />
              </>
            )}
            <label>
              Authenticator code
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                required
              />
            </label>
            <button className="shop-primary" disabled={busy}>
              Verify owner access
            </button>
          </form>
        )}
        <ErrorMessage error={error} />
      </section>
    );
  return (
    <div className="shop-admin">
      <aside className="shop-admin-side">
        <h2>
          Nursery
          <br />
          desk.
        </h2>
        <nav className="shop-admin-nav" aria-label="Nursery desk navigation">
          {[
            ["plants", "Plants & stock"],
            ["orders", "Orders"],
            ["community", "Reviews & messages"],
            ["delivery", "Delivery & policies"],
          ].map(([key, label]) => (
            <button
              key={key}
              aria-current={tab === key ? "page" : undefined}
              onClick={() => {
                setTab(key);
                setEditing(null);
                setMessage("");
                setError("");
              }}
            >
              {label}
            </button>
          ))}
          <a href="#/shop">View storefront ↗</a>
        </nav>
      </aside>
      <section className="shop-admin-content">
        <Intro
          eyebrow="Adenium Heaven / Owner"
          title={
            tab === "plants"
              ? editing
                ? editing.id
                  ? "Edit listing"
                  : "Add listing"
                : "Plants & stock"
              : tab === "orders"
                ? "Orders"
                : tab === "community"
                  ? "Reviews & messages"
                  : "Delivery & policies"
          }
        >
          {tab === "plants" && !editing && (
            <button
              className="shop-secondary"
              disabled={busy}
              onClick={() => {
                setError("");
                setMessage("");
                setEditing({
                  name: "",
                  reference: "",
                  description: "",
                  photoId: "",
                  type: "",
                  price: 0,
                  discount: 0,
                  stock: 0,
                  size: "",
                  shipsAs: "",
                  published: false,
                });
              }}
            >
              Add listing +
            </button>
          )}
        </Intro>
        {!editing && <ErrorMessage error={error} />}
        <p className="shop-save-status" role="status">
          {message}
        </p>
        {tab === "plants" && (
          <>
            {editing ? (
              <ProductEditor
                key={editing.id || "new"}
                value={editing}
                saveError={error}
                setValue={setEditing}
                busy={busy}
                onCancel={() => {
                  setError("");
                  setMessage("");
                  setEditing(null);
                }}
                onSave={(product) => {
                  run(
                    async () => {
                      await api(
                        editing.id
                          ? `/admin/products/${editing.id}`
                          : "/admin/products",
                        { method: editing.id ? "PUT" : "POST", body: product },
                      );
                      setEditing(null);
                    },
                    product.published ? "Listing published." : "Draft saved.",
                  );
                }}
              />
            ) : (
              <div>
                {products.map((p) => (
                  <article key={p.id} className="shop-inventory">
                    <Photo product={p} />
                    <div>
                      <p className="shop-inventory-meta">
                        <span>{p.reference}</span>
                        <span>
                          {p.type === "enquiry" ? "Enquiry" : typeLabel[p.type]}
                        </span>
                        <span
                          className={p.published ? "shop-listing-live" : ""}
                        >
                          {p.published ? "Published" : "Draft"}
                        </span>
                      </p>
                      <h2>{p.name}</h2>
                      <p className="shop-note">
                        {p.type === "enquiry"
                          ? "Enquiry only"
                          : `${money(price(p))} · ${p.stock} available${p.discount ? ` · ${p.discount}% off` : ""}`}
                      </p>
                      <button
                        className="shop-link"
                        onClick={() => {
                          setError("");
                          setMessage("");
                          setEditing({ ...p });
                        }}
                      >
                        Edit listing →
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
        {tab === "orders" && (
          <>
            {!orders.length && <p>No orders yet.</p>}
            {orders.map((o) => (
              <article className="shop-admin-order" key={o.id}>
                <div className="shop-admin-order-header">
                  <div>
                    <p className="shop-eyebrow">
                      {o.id.slice(0, 8).toUpperCase()} ·{" "}
                      {new Date(o.created).toLocaleDateString("en-IN")}
                    </p>
                    <h2>{o.address.name}</h2>
                    <p className="shop-note">
                      {o.paymentStatus.replaceAll("_", " ")} / {o.fulfillment} ·{" "}
                      {money(o.total)}
                    </p>
                  </div>
                  <a className="shop-link" href={`#/order/${o.id}`}>
                    Open order ↗
                  </a>
                </div>
                {o.items.map((i) => (
                  <div className="shop-packing-item" key={i.id}>
                    <Photo product={i} />
                    <div>
                      <p>
                        {i.name} × {i.quantity}
                      </p>
                      <p className="shop-note">
                        {i.reference} · {i.size} · {i.shipsAs}
                      </p>
                    </div>
                  </div>
                ))}
                <p className="shop-note">
                  {o.address.address}, {o.address.city}, {o.address.state}{" "}
                  {o.address.pin}
                  <br />
                  {o.address.mobile} · {o.address.email}
                </p>
                {o.paymentStatus === "paid" &&
                  o.fulfillment === "unfulfilled" && (
                    <button
                      className="shop-secondary"
                      disabled={busy}
                      onClick={() =>
                        run(
                          () =>
                            api(`/admin/orders/${o.id}/fulfillment`, {
                              method: "PUT",
                              body: { state: "packing" },
                            }),
                          "Packing started.",
                        )
                      }
                    >
                      Start packing
                    </button>
                  )}
                {o.paymentStatus === "paid" && o.fulfillment === "packing" && (
                  <form
                    className="shop-dispatch-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      run(
                        () =>
                          api(`/admin/orders/${o.id}/fulfillment`, {
                            method: "PUT",
                            body: {
                              state: "shipped",
                              tracking: tracking[o.id],
                            },
                          }),
                        "Order dispatched. Tracking email queued.",
                      );
                    }}
                  >
                    <label>
                      Courier
                      <input
                        required
                        value={tracking[o.id]?.courier || ""}
                        onChange={(e) =>
                          setTracking({
                            ...tracking,
                            [o.id]: {
                              ...tracking[o.id],
                              courier: e.target.value,
                            },
                          })
                        }
                      />
                    </label>
                    <label>
                      Tracking number
                      <input
                        required
                        value={tracking[o.id]?.number || ""}
                        onChange={(e) =>
                          setTracking({
                            ...tracking,
                            [o.id]: {
                              ...tracking[o.id],
                              number: e.target.value,
                            },
                          })
                        }
                      />
                    </label>
                    <button className="shop-primary" disabled={busy}>
                      Mark dispatched
                    </button>
                  </form>
                )}
                {o.paymentStatus === "paid" && o.fulfillment === "shipped" && (
                  <button
                    className="shop-secondary"
                    disabled={busy}
                    onClick={() =>
                      run(
                        () =>
                          api(`/admin/orders/${o.id}/fulfillment`, {
                            method: "PUT",
                            body: { state: "delivered" },
                          }),
                        "Marked delivered.",
                      )
                    }
                  >
                    Mark delivered
                  </button>
                )}
                {["paid", "refund_required", "refund_pending"].includes(
                  o.paymentStatus,
                ) &&
                  (refundId === o.id ? (
                    <div className="shop-refund">
                      <p>
                        Issue a full {money(o.total)} refund? This cancels
                        fulfilment. Stock will require manual inspection and
                        adjustment.
                      </p>
                      <div className="shop-actions">
                        <button
                          disabled={busy}
                          className="shop-primary"
                          onClick={() =>
                            run(async () => {
                              await api(`/admin/orders/${o.id}/refund`, {
                                method: "POST",
                                body: { confirm: "REFUND" },
                              });
                              setRefundId(null);
                            }, "Refund request recorded.")
                          }
                        >
                          Confirm full refund
                        </button>
                        <button
                          className="shop-secondary"
                          onClick={() => setRefundId(null)}
                        >
                          Keep order
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      className="shop-link"
                      onClick={() => setRefundId(o.id)}
                    >
                      Cancel & refund order
                    </button>
                  ))}
              </article>
            ))}
          </>
        )}
        {tab === "community" && <CommunityInbox />}
        {tab === "delivery" && (
          <SettingsEditor
            settings={settings}
            setSettings={setSettings}
            busy={busy}
            health={health}
            onSave={(e) => {
              e.preventDefault();
              run(
                () => api("/admin/settings", { method: "PUT", body: settings }),
                "Delivery and policy settings saved.",
              );
            }}
          />
        )}
      </section>
    </div>
  );
}
function ProductEditor({
  value: p,
  setValue,
  busy,
  onSave,
  onCancel,
  saveError,
}) {
  const { photos, photosById, api, refresh, config } = useCommerce();
  const [uploaded, setUploaded] = useState(null);
  const selectedPhoto =
    photosById[p.photoId] || (uploaded?.id === p.photoId ? uploaded : null);
  const fileInput = useRef(null);
  const active = useRef(true);
  const editorRef = useRef(null);
  useEffect(() => {
    active.current = true;
    editorRef.current
      ?.closest(".shop-admin-content")
      ?.scrollIntoView({ block: "start" });
    return () => {
      active.current = false;
    };
  }, []);
  const [uploading, setUploading] = useState(false),
    [uploadError, setUploadError] = useState(""),
    [photoSource, setPhotoSource] = useState(null),
    [draft, setDraft] = useState(() => ({
      price: p.id ? String(p.price / 100) : "",
      discount: p.id ? String(p.discount) : "",
      stock: p.id ? String(p.stock) : "",
      deliveryCharge:
        p.deliveryCharge == null ? "" : String(p.deliveryCharge / 100),
    })),
    [numberError, setNumberError] = useState("");
  const upload = async (file) => {
    if (!active.current) return;
    setUploading(true);
    setUploadError("");
    try {
      if (file.size > 10 * 1024 * 1024)
        throw new Error("Choose a photo smaller than 10 MB.");
      const photo = await api("/admin/photos", {
        method: "POST",
        headers: { "Content-Type": file.type },
        rawBody: file,
      });
      await refresh();
      if (!active.current) return;
      setUploaded(photo);
      setValue((current) =>
        current ? { ...current, photoId: photo.id } : current,
      );
      setPhotoSource(null);
    } catch (e) {
      setUploadError(e.message);
    } finally {
      setUploading(false);
    }
  };
  const field = (key, value) =>
    setValue((current) => ({ ...current, [key]: value }));
  const numberField = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setNumberError("");
  };
  const selling = p.type === "exact" || p.type === "batch";
  const numbers = () =>
    productNumbers(
      {
        ...draft,
        price: draft.price || (selling ? "" : "0"),
        discount: draft.discount || "0",
        stock: draft.stock || (selling ? "" : "0"),
      },
      p.type,
    );
  let salePrice;
  if (selling && draft.price && draft.discount) {
    try {
      salePrice = money(price(numbers()));
    } catch {
      salePrice = null;
    }
  }
  return (
    <form
      ref={editorRef}
      className="shop-product-editor"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy || uploading || photoSource) return;
        try {
          if (!selectedPhoto) {
            setUploadError("Add a plant photo before saving.");
            editorRef.current?.scrollIntoView({ block: "start" });
            return;
          }
          if (selling && !Number(draft.price))
            throw new Error("Enter a price above ₹0.");
          const values = selling
            ? numbers()
            : { price: p.price, stock: p.stock, discount: p.discount };
          setNumberError("");
          onSave({ ...p, ...values });
        } catch (error) {
          setNumberError(error.message);
        }
      }}
    >
      <div className="shop-editor-photo">
        {photoSource ? (
          <PhotoEditor
            key={photoSource.key}
            source={photoSource}
            busy={uploading}
            onApply={upload}
            onCancel={() => {
              setPhotoSource(null);
              setUploadError("");
            }}
          />
        ) : (
          <>
            {selectedPhoto && (
              <NurseryPhoto photo={selectedPhoto} fit="contain" />
            )}
            <input
              type="file"
              hidden
              ref={fileInput}
              aria-label="Upload plant photo"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy || uploading || !config.storageReady}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                if (file.size > 10 * 1024 * 1024) {
                  setUploadError("Choose a photo smaller than 10 MB.");
                  return;
                }
                if (
                  !["image/jpeg", "image/png", "image/webp"].includes(file.type)
                ) {
                  setUploadError("Choose a JPEG, PNG or WebP photograph.");
                  return;
                }
                setUploadError("");
                upload(file);
              }}
            />

            {config.storageReady && (
              <button
                type="button"
                className={p.photoId ? "shop-secondary" : "listing-upload"}
                disabled={busy || uploading}
                onClick={() => fileInput.current.click()}
              >
                {uploading
                  ? "Uploading photo…"
                  : p.photoId
                    ? "Change photo"
                    : "Add plant photo +"}
              </button>
            )}
            {selectedPhoto && config.storageReady && (
              <button
                type="button"
                className="shop-link"
                disabled={busy || uploading}
                onClick={() => {
                  setUploadError("");
                  setPhotoSource({ src: selectedPhoto.src, key: Date.now() });
                }}
              >
                Edit photo
              </button>
            )}
            {!config.storageReady && (
              <p className="shop-note">
                Choose a saved photo below. Uploads are unavailable.
              </p>
            )}
            <details className="listing-library">
              <summary>Choose a saved photo</summary>
              <div>
                {photos.map((photo) => (
                  <button
                    type="button"
                    key={photo.id}
                    disabled={busy || uploading}
                    aria-pressed={p.photoId === photo.id}
                    onClick={(event) => {
                      field("photoId", photo.id);
                      setUploadError("");
                      event.currentTarget.closest("details").open = false;
                    }}
                  >
                    <NurseryPhoto photo={photo} fit="contain" sizes="96px" />
                    {photo.reference}
                  </button>
                ))}
              </div>
            </details>
          </>
        )}
        {uploadError && (
          <p className="shop-error" role="alert">
            {uploadError}
          </p>
        )}
      </div>
      <fieldset className="shop-editor-fields" disabled={busy || uploading}>
        <label>
          Plant name *
          <input
            required
            pattern={String.raw`.*\S.*`}
            maxLength={200}
            value={p.name}
            onChange={(e) => field("name", e.target.value)}
          />
        </label>
        <label>
          Plant reference (optional)
          <input
            maxLength={40}
            autoCapitalize="characters"
            placeholder="Leave blank for an automatic code"
            value={p.reference || ""}
            onChange={(e) => field("reference", e.target.value)}
          />
        </label>
        <label>
          Description
          <textarea
            rows={3}
            maxLength={2000}
            value={p.description}
            onChange={(e) => field("description", e.target.value)}
          />
        </label>
        <label>
          Listing type *
          <select
            required
            value={p.type}
            onChange={(e) => {
              field("type", e.target.value);
              setNumberError("");
              if (
                e.target.value === "exact" &&
                (draft.stock === "" || Number(draft.stock) > 1)
              )
                numberField("stock", "1");
            }}
          >
            <option value="" disabled>
              Choose how to list this plant
            </option>
            <option value="enquiry">Enquiry only</option>
            <option value="exact">Exact plant pictured</option>
            <option value="batch">Batch of similar plants</option>
          </select>
        </label>
        {selling && (
          <>
            {" "}
            <div className="shop-form-grid">
              <label>
                Price (₹, tax included) *
                <input
                  type="text"
                  inputMode="decimal"
                  maxLength={12}
                  required
                  value={draft.price}
                  onChange={(e) => numberField("price", e.target.value)}
                />
              </label>
              <label>
                Discount (%)
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={3}
                  placeholder="Optional"
                  value={draft.discount}
                  onChange={(e) => numberField("discount", e.target.value)}
                />
              </label>
              <label>
                Available stock {p.type === "exact" ? "(0 or 1)" : ""} *
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={5}
                  required
                  value={draft.stock}
                  onChange={(e) => numberField("stock", e.target.value)}
                />
              </label>
              <label>
                Measured size *
                <input
                  maxLength={200}
                  required={p.type !== "enquiry"}
                  value={p.size}
                  onChange={(e) => field("size", e.target.value)}
                />
              </label>
              <label className="shop-span-two">
                Ships as *
                <input
                  maxLength={200}
                  required={p.type !== "enquiry"}
                  placeholder="Pot or bare root"
                  value={p.shipsAs}
                  onChange={(e) => field("shipsAs", e.target.value)}
                />
              </label>
              <label className="shop-span-two">
                Delivery charge for this listing (₹, optional)
                <input
                  type="text"
                  inputMode="decimal"
                  maxLength={10}
                  placeholder="Leave blank for zone rate or free delivery"
                  value={draft.deliveryCharge}
                  onChange={(e) =>
                    numberField("deliveryCharge", e.target.value)
                  }
                />
              </label>
            </div>
            <p className="shop-note">
              Delivery applies once per listing. Enter 0 for free delivery.
            </p>
            {salePrice && <p className="shop-note">Sale price: {salePrice}</p>}
          </>
        )}
        <label className="shop-check">
          <input
            type="checkbox"
            checked={p.published}
            onChange={(e) => field("published", e.target.checked)}
          />{" "}
          Show in the shop
        </label>
        <ErrorMessage error={saveError} />
        {numberError && (
          <p className="shop-error" role="alert">
            {numberError}
          </p>
        )}
        {photoSource && (
          <p className="shop-note">
            Use the edited photo or cancel the edit to save.
          </p>
        )}
        <div className="shop-actions">
          <button
            className="shop-primary"
            disabled={busy || uploading || Boolean(photoSource)}
          >
            {busy ? "Saving…" : p.published ? "Save & publish" : "Save draft"}
          </button>
          <button type="button" className="shop-secondary" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </fieldset>
    </form>
  );
}
function SettingsEditor({ settings: s, setSettings, busy, onSave, health }) {
  return (
    <form className="shop-settings" onSubmit={onSave}>
      <label className="shop-check">
        <input
          type="checkbox"
          checked={s.checkoutEnabled}
          onChange={(e) =>
            setSettings({ ...s, checkoutEnabled: e.target.checked })
          }
        />{" "}
        Accept online orders
      </label>
      <p className="shop-note">
        Payments also require configured PhonePe or Cashfree credentials. All
        policies and the dispatch estimate must be complete before checkout
        opens. Shipping zones are optional.
      </p>
      <label>
        Dispatch estimate
        <input
          maxLength={300}
          value={s.dispatch}
          onChange={(e) => setSettings({ ...s, dispatch: e.target.value })}
        />
      </label>
      <h2>Shipping zones (optional)</h2>
      <p className="shop-note">
        Leave zones empty to accept any valid Indian delivery PIN and use
        listing delivery charges. If you add zones, only their matching PIN
        codes can order. The zone fee is charged once for listings without their
        own delivery charge.
      </p>
      {s.zones.map((z, i) => (
        <div className="shop-zone" key={i}>
          <label>
            Zone name
            <input
              required
              value={z.name}
              onChange={(e) =>
                setSettings({
                  ...s,
                  zones: s.zones.map((x, j) =>
                    j === i ? { ...x, name: e.target.value } : x,
                  ),
                })
              }
            />
          </label>
          <label>
            PIN prefixes (comma separated)
            <input
              required
              value={z.prefixes.join(",")}
              onChange={(e) =>
                setSettings({
                  ...s,
                  zones: s.zones.map((x, j) =>
                    j === i
                      ? {
                          ...x,
                          prefixes: e.target.value
                            .split(",")
                            .map((p) => p.trim()),
                        }
                      : x,
                  ),
                })
              }
            />
          </label>
          <label>
            Shipping (₹)
            <input
              type="number"
              min={0}
              step="0.01"
              required
              value={z.fee / 100}
              onChange={(e) =>
                setSettings({
                  ...s,
                  zones: s.zones.map((x, j) =>
                    j === i
                      ? { ...x, fee: Math.round(Number(e.target.value) * 100) }
                      : x,
                  ),
                })
              }
            />
          </label>
          <button
            className="shop-link"
            type="button"
            onClick={() =>
              setSettings({ ...s, zones: s.zones.filter((_, j) => j !== i) })
            }
          >
            Remove zone
          </button>
        </div>
      ))}
      <button
        className="shop-secondary"
        type="button"
        onClick={() =>
          setSettings({
            ...s,
            zones: [...s.zones, { name: "", prefixes: [], fee: 0 }],
          })
        }
      >
        Add shipping zone +
      </button>
      <p className="shop-note">
        Use a complete six-digit PIN for a single locality or a prefix for a
        wider area. The most specific matching prefix wins.
      </p>
      <p className="shop-note">
        You can preview basic policy drafts below and use them as a starting
        point. Review them and add your business contact details and specific
        arrangements before publishing. Existing text changes only when you
        choose a draft and save these settings.
      </p>
      {Object.entries({
        shipping: "Shipping policy",
        returns: "Cancellations, refunds & arrival damage",
        privacy: "Privacy policy",
        terms: "Terms of sale",
      }).map(([key, label]) => (
        <div className="shop-policy-editor" key={key}>
          <label>
            {label}
            <textarea
              rows={5}
              value={s.policies[key]}
              onChange={(e) =>
                setSettings({
                  ...s,
                  policies: { ...s.policies, [key]: e.target.value },
                })
              }
            />
          </label>
          <details className="shop-policy-draft">
            <summary>Preview basic {label.toLowerCase()} draft</summary>
            <p>{policyDrafts[key]}</p>
            <button
              className="shop-secondary"
              type="button"
              disabled={busy}
              onClick={() =>
                setSettings({
                  ...s,
                  policies: { ...s.policies, [key]: policyDrafts[key] },
                })
              }
            >
              {s.policies[key].trim()
                ? "Replace this field with draft"
                : "Use this draft"}
            </button>
          </details>
        </div>
      ))}
      {health && (
        <div className="shop-health">
          <p>
            Customer accounts:{" "}
            {health.accounts ? "configured" : "setup required"}
          </p>
          <p>Payments: {health.payments ? "configured" : "setup required"}</p>
          <p>
            Order emails: {health.email ? "configured" : "SMTP setup required"}
          </p>
          <p>Unsent order emails: {health.pendingEmails}</p>
        </div>
      )}
      <button className="shop-primary" disabled={busy}>
        Save delivery & policies ↗
      </button>
    </form>
  );
}
function Policy({ id }) {
  const { config } = useCommerce(),
    title = {
      shipping: "Shipping",
      returns: "Cancellations, refunds & arrival damage",
      privacy: "Privacy",
      terms: "Terms of sale",
    }[id];
  return (
    <section className="shop-page shop-policy">
      <Intro eyebrow="Adenium Heaven" title={title || "Policy"} />
      <p>
        {config.settings.policies[id] ||
          "This policy is being prepared. Please contact the nursery for details before purchasing."}
      </p>
      <a className="shop-link" href="#/shop">
        Return to collection →
      </a>
    </section>
  );
}
export default function Shop({ route }) {
  const { loading, error, config, refresh } = useCommerce(),
    [page, rawId] = route.replace(/^#\//, "").split("/"),
    id = rawId?.split("?")[0];
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = `${{ shop: "The collection", cart: "Your bag", checkout: "Checkout", account: "My account", admin: "Nursery desk", plant: "Plant details", order: "Your order", policy: "Information", feedback: "Feedback & questions" }[page] || "Shop"} · Adenium Heaven`;
  }, [route, page]);
  return (
    <div className="shop-shell">
      <div className="shop-topline">
        {config?.preview
          ? "LOCAL PREVIEW · Sample prices, stock & orders · No real payments"
          : "Grown with patience. Shipped with care."}
      </div>
      {loading && !config ? (
        <div className="shop-page">Loading the nursery…</div>
      ) : error && !config ? (
        <div className="shop-page">
          <ErrorMessage error={error} />
          <button className="shop-secondary" onClick={refresh}>
            Try again
          </button>
          <p className="shop-note">
            The nursery is available for enquiries while the shop is being
            configured.
          </p>
          <a href="#collection" className="shop-link">
            Back to nursery photographs →
          </a>
        </div>
      ) : (
        <>
          {page === "shop" ? (
            <Catalog />
          ) : page === "plant" ? (
            <Product id={id} key={id} />
          ) : page === "cart" ? (
            <Cart />
          ) : page === "checkout" ? (
            <Checkout />
          ) : page === "account" ? (
            <Account />
          ) : page === "admin" ? (
            <Admin />
          ) : page === "order" ? (
            <Order key={id} id={id} />
          ) : page === "feedback" ? (
            <section className="shop-page">
              <Intro
                eyebrow="Let’s keep growing"
                title="Talk to the nursery."
              />
              <Community />
            </section>
          ) : page === "policy" ? (
            <Policy id={id} />
          ) : (
            <Empty title="Page not found." />
          )}
        </>
      )}
      <footer className="shop-footer">
        <span>Adenium Heaven · Tumsar, Maharashtra</span>
        <div>
          <a href="#/feedback">Feedback & questions</a>
          <a href="#/policy/shipping">Shipping</a>
          <a href="#/policy/returns">Returns</a>
          <a href="#/policy/privacy">Privacy</a>
          <a href="#/policy/terms">Terms</a>
          <a href="#/admin">Nursery desk ↗</a>
        </div>
      </footer>
    </div>
  );
}
