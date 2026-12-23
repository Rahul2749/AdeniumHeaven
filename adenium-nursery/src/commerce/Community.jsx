import { useCallback, useEffect, useState } from "react";
import { Star } from "lucide-react";
import { useCommerce } from "./CommerceContext";
import "./Community.css";

const labels = { review: "Review", question: "Question", feedback: "Feedback" };
function Message({ item, privateView = false }) {
  return (
    <article className="community-message">
      <div className="community-message-head">
        <strong>{item.name}</strong>
        <span>{new Date(item.created).toLocaleDateString("en-IN")}</span>
      </div>
      <p className="community-meta">
        {labels[item.kind]}
        {item.rating ? ` · ${item.rating}/5 stars` : ""}
        {item.verified ? " · Verified purchase" : ""}
        {privateView
          ? ` · ${item.public ? "Public submission" : "Private"} · ${item.status === "pending" ? "Awaiting review" : item.status === "hidden" ? "Not published" : "Published"}`
          : ""}
      </p>
      <p className="community-body">{item.body}</p>
      {item.reply && (
        <div className="community-reply">
          <strong>Adenium Heaven replied</strong>
          <p>{item.reply}</p>
        </div>
      )}
    </article>
  );
}
export default function Community({ productId, productName }) {
  const { api, user, config, previewSession } = useCommerce();
  const [items, setItems] = useState([]),
    [mine, setMine] = useState([]),
    [next, setNext] = useState(null),
    [mineNext, setMineNext] = useState(null),
    [summary, setSummary] = useState(null);
  const [mode, setMode] = useState("public"),
    [kind, setKind] = useState(productId ? "review" : "question"),
    [rating, setRating] = useState(0),
    [name, setName] = useState(""),
    [body, setBody] = useState(""),
    [share, setShare] = useState(false);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true);
  const query = productId ? `productId=${encodeURIComponent(productId)}` : "";
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [publicData, myData] = await Promise.all([
        api(`/community?${query}`),
        user
          ? api(`/community/mine?${query}`)
          : Promise.resolve({ items: [], next: null }),
      ]);
      setItems(publicData.items);
      setNext(publicData.next);
      setSummary(publicData.summary);
      setMine(myData.items);
      setMineNext(myData.next);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [api, query, user]);
  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load]);
  const more = async () => {
    setBusy(true);
    try {
      const own = mode === "mine",
        cursor = own ? mineNext : next;
      const data = await api(
        `/community${own ? "/mine" : ""}?${query}&before=${cursor}`,
      );
      if (own) {
        setMine((previous) => [...previous, ...data.items]);
        setMineNext(data.next);
      } else {
        setItems((previous) => [...previous, ...data.items]);
        setNext(data.next);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api("/community", {
        method: "POST",
        body: {
          kind,
          name,
          body,
          productId: productId || null,
          rating: kind === "review" ? rating : null,
          public: kind === "review" ? true : share,
        },
      });
      setName("");
      setBody("");
      setRating(0);
      setShare(false);
      setKind(productId ? "review" : "question");
      setMode("mine");
      setNotice(
        kind === "review"
          ? "Thank you. Your review is saved and will appear publicly after moderation."
          : "Message sent. Read the nursery’s reply in My messages.",
      );
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const displayed = mode === "mine" ? mine : items;
  return (
    <section
      className="community"
      aria-label={
        productId ? "Product reviews and questions" : "Feedback and questions"
      }
    >
      <div className="community-heading">
        <div>
          <p className="shop-eyebrow">
            {productId ? "From fellow growers" : "We’re here to help"}
          </p>
          <h2>{productId ? "Reviews & questions" : "Feedback & questions"}</h2>
        </div>
        {productId && (
          <p className="community-rating">
            {summary?.count ? (
              <>
                <Star size={18} aria-hidden="true" /> {summary.average}/5{" "}
                <span>
                  ({summary.count} {summary.count === 1 ? "review" : "reviews"})
                </span>
              </>
            ) : (
              "No reviews yet"
            )}
          </p>
        )}
      </div>
      <div className="community-layout">
        <div>
          <div className="community-tabs" aria-label="Message views">
            <button
              type="button"
              aria-pressed={mode === "public"}
              onClick={() => setMode("public")}
            >
              Public {productId ? "reviews & questions" : "conversation"}
            </button>
            {user && (
              <button
                type="button"
                aria-pressed={mode === "mine"}
                onClick={() => setMode("mine")}
              >
                My messages ({mine.length}
                {mineNext ? "+" : ""})
              </button>
            )}
          </div>
          {loading ? (
            <p className="shop-note">Loading messages…</p>
          ) : displayed.length ? (
            displayed.map((item) => (
              <Message
                key={item.id}
                item={item}
                privateView={mode === "mine"}
              />
            ))
          ) : (
            <p className="shop-note">
              {mode === "mine"
                ? "Your messages and replies will appear here."
                : productId
                  ? "Be the first to share your experience or ask about this plant."
                  : "No public messages yet. You can send a private question below."}
            </p>
          )}
          {(mode === "mine" ? mineNext : next) && (
            <button
              className="shop-secondary"
              type="button"
              disabled={busy}
              onClick={more}
            >
              Load more messages
            </button>
          )}
          <button
            className="shop-link"
            type="button"
            disabled={busy || loading}
            onClick={load}
          >
            Refresh replies
          </button>
        </div>
        <div className="community-form-panel">
          <h3>{productId ? "Share or ask" : "Talk to the nursery"}</h3>
          {!user ? (
            <>
              <p className="shop-note">
                Sign in to post a review, send a question and keep track of our
                replies.
              </p>
              {config.preview ? (
                <button
                  className="shop-primary"
                  type="button"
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
                  Use preview customer account
                </button>
              ) : (
                <a className="shop-primary" href="#/account">
                  Sign in to write
                </a>
              )}
            </>
          ) : (
            <form onSubmit={submit}>
              <fieldset className="community-fields" disabled={busy}>
                <p className="community-meta">Posting as {user.email}</p>
                <label>
                  Message type
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value)}
                  >
                    {productId && (
                      <option value="review">Product review</option>
                    )}
                    <option value="question">Ask a question</option>
                    {!productId && (
                      <option value="feedback">Share feedback</option>
                    )}
                  </select>
                </label>
                <label>
                  {kind === "review" ? "Public display name" : "Display name"}
                  <input
                    required
                    minLength={2}
                    maxLength={60}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="nickname"
                  />
                </label>
                {kind === "review" && (
                  <fieldset className="community-stars">
                    <legend>Your rating</legend>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <label key={n} className={rating >= n ? "selected" : ""}>
                        <input
                          type="radio"
                          name={`rating-${productId}`}
                          value={n}
                          checked={rating === n}
                          onChange={() => setRating(n)}
                          required
                        />
                        <Star
                          size={23}
                          fill={rating >= n ? "currentColor" : "none"}
                          aria-hidden="true"
                        />
                        <span className="sr-only">
                          {n} {n === 1 ? "star" : "stars"}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                )}
                <label>
                  {kind === "review"
                    ? `Your experience with ${productName}`
                    : kind === "question"
                      ? "Your question"
                      : "Your feedback"}
                  <textarea
                    rows={4}
                    required
                    minLength={10}
                    maxLength={3000}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder={
                      kind === "review"
                        ? "Tell other growers about your plant."
                        : "How can we help?"
                    }
                  />
                </label>
                {kind === "review" ? (
                  <p className="shop-note">
                    Your display name, rating and review may be published after
                    moderation. Your email stays private. Please leave contact
                    or order details out of your review.
                  </p>
                ) : (
                  <label className="shop-check">
                    <input
                      type="checkbox"
                      checked={share}
                      onChange={(e) => setShare(e.target.checked)}
                    />
                    <span>
                      Allow my display name, message and the nursery’s reply to
                      be shown publicly. Leave unchecked to keep this
                      conversation private.
                    </span>
                  </label>
                )}
                <button className="shop-primary" disabled={busy || loading}>
                  {busy
                    ? "Sending…"
                    : kind === "review"
                      ? "Submit review"
                      : "Send message"}
                </button>
              </fieldset>
            </form>
          )}
          {error && (
            <p className="shop-error" role="alert">
              {error}
            </p>
          )}
          <p className="community-success" role="status">
            {notice}
          </p>
        </div>
      </div>
    </section>
  );
}

export function CommunityInbox() {
  const { api, products } = useCommerce(),
    [filter, setFilter] = useState("pending"),
    [items, setItems] = useState([]),
    [next, setNext] = useState(null),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [editing, setEditing] = useState(null);
  const load = useCallback(async () => {
    setBusy(true);
    try {
      const data = await api(`/admin/community?status=${filter}`);
      setItems(data.items);
      setNext(data.next);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }, [api, filter]);
  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load]);
  const more = async () => {
    setBusy(true);
    try {
      const data = await api(
        `/admin/community?status=${filter}&before=${next}`,
      );
      setItems((previous) => [...previous, ...data.items]);
      setNext(data.next);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/admin/community/${editing.id}`, {
        method: "PUT",
        body: {
          version: editing.version,
          status: editing.status,
          reply: editing.reply,
        },
      });
      setEditing(null);
      setMessage(
        "Reply and visibility saved. The customer can read your reply in My messages.",
      );
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="community-inbox"
      aria-label="Reviews and customer messages"
    >
      <p className="shop-note">
        Reply to customers here. Public submissions appear on the website only
        after publication. Private messages and replies stay visible to the
        customer and nursery.
      </p>
      <div className="community-inbox-tools">
        <label>
          Show messages
          <select
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setEditing(null);
            }}
          >
            <option value="pending">Needs review</option>
            <option value="all">All messages</option>
            <option value="published">Published</option>
            <option value="hidden">Hidden</option>
          </select>
        </label>
        <button
          type="button"
          className="shop-secondary"
          onClick={load}
          disabled={busy}
        >
          Refresh inbox
        </button>
      </div>
      {error && (
        <p className="shop-error" role="alert">
          {error}
        </p>
      )}
      <p role="status">{message}</p>
      {!items.length && !busy && (
        <p className="shop-note">No messages in this view.</p>
      )}
      {items.map((item) => (
        <div key={item.id} className="community-inbox-item">
          <p className="community-meta">
            {item.productId
              ? products.find((p) => p.id === item.productId)?.name ||
                "Product listing"
              : "General enquiry"}{" "}
            · {item.email}
          </p>
          <Message item={item} privateView />
          {editing?.id === item.id ? (
            <form onSubmit={save}>
              <label>
                Reply to customer
                <textarea
                  rows={4}
                  maxLength={3000}
                  value={editing.reply}
                  onChange={(e) =>
                    setEditing({ ...editing, reply: e.target.value })
                  }
                />
              </label>
              <label>
                Visibility
                <select
                  value={editing.status}
                  onChange={(e) =>
                    setEditing({ ...editing, status: e.target.value })
                  }
                >
                  <option value="pending">Awaiting review</option>
                  {item.public && (
                    <option value="published">Publish message and reply</option>
                  )}
                  <option value="hidden">Keep off public pages</option>
                </select>
              </label>
              {!item.public && (
                <p className="shop-note">
                  This customer chose a private conversation. Publication is
                  disabled.
                </p>
              )}
              <div className="shop-actions">
                <button className="shop-primary" disabled={busy}>
                  Save reply & visibility
                </button>
                <button
                  type="button"
                  className="shop-secondary"
                  onClick={() => setEditing(null)}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="shop-secondary"
              disabled={busy}
              onClick={() => setEditing({ ...item })}
            >
              Reply & moderate
            </button>
          )}
        </div>
      ))}
      {next && (
        <button
          className="shop-secondary"
          type="button"
          disabled={busy}
          onClick={more}
        >
          Load more messages
        </button>
      )}
    </section>
  );
}
