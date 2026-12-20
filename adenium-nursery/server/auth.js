import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import * as OTPAuth from "otpauth";
import QRCode from "qrcode";
import { rateLimit } from "express-rate-limit";
import { StoreError } from "./store.js";

const hash = (value) => createHash("sha256").update(value).digest("hex");
const equal = (a, b) =>
  typeof a === "string" &&
  typeof b === "string" &&
  a.length === b.length &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
export function cleanEmail(value) {
  if (
    typeof value !== "string" ||
    value.length > 250 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  )
    throw new StoreError("Enter a valid email address.");
  return value.trim().toLowerCase();
}
export function createAuth({
  db,
  mailer,
  from,
  secret,
  secure = false,
  clock = () => Date.now(),
}) {
  if (!secret) return null;
  const key = Buffer.from(secret, "base64");
  if (key.length !== 32)
    throw new Error(
      "AUTH_SECRET must be a base64-encoded 32-byte random value.",
    );
  const digest = (email, code) =>
    createHmac("sha256", key).update(`${email}:${code}`).digest("hex");
  const seal = (value) => {
    const iv = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", key, iv);
    const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
  };
  const unseal = (value) => {
    const bytes = Buffer.from(value, "base64"),
      cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
    cipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([
      cipher.update(bytes.subarray(28)),
      cipher.final(),
    ]).toString("utf8");
  };
  const totp = (base32, email) =>
    new OTPAuth.TOTP({
      issuer: "Adenium Heaven",
      label: email,
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(base32),
    });
  const cookieOptions = {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/api",
  };
  const cookieToken = (req) =>
    req
      .get("Cookie")
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith("ah_session="))
      ?.slice(11);
  async function newSession(userId, mfaUntil = 0, oldHash) {
    const token = randomBytes(32).toString("hex");
    await db.exec(
      "INSERT INTO auth_sessions(token_hash,user_id,expires,mfa_until) VALUES($1,$2,$3,$4)",
      [hash(token), userId, clock() + 7 * 86400000, mfaUntil],
    );
    if (oldHash)
      await db.exec("DELETE FROM auth_sessions WHERE token_hash=$1", [oldHash]);
    return token;
  }
  const publicUser = (row) => ({
    id: row.id,
    email: row.email,
    admin: row.role === "admin",
    aal: row.mfa_until > clock() ? "aal2" : "aal1",
  });
  const auth = {
    ready: Boolean(mailer && from),
    async getUser(req) {
      const token = cookieToken(req);
      if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
      const row = await db.one(
        "SELECT u.*,s.mfa_until FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires>$2",
        [hash(token), clock()],
      );
      if (!row) return null;
      req.authSession = hash(token);
      return publicUser(row);
    },
    async logout(req, res) {
      const token = cookieToken(req);
      if (token)
        await db.exec("DELETE FROM auth_sessions WHERE token_hash=$1", [
          hash(token),
        ]);
      res.clearCookie("ah_session", cookieOptions);
    },
    async cleanup() {
      await db.exec("DELETE FROM auth_sessions WHERE expires<$1", [clock()]);
      await db.exec("DELETE FROM login_codes WHERE expires<$1", [clock()]);
    },
    mount(app) {
      const limit = () =>
        rateLimit({
          windowMs: 15 * 60000,
          limit: 20,
          standardHeaders: "draft-8",
          legacyHeaders: false,
          message: {
            error: "Too many sign-in attempts. Please wait 15 minutes.",
          },
        });
      app.post("/api/auth/request-code", limit(), async (req, res) => {
        if (!auth.ready)
          throw new StoreError("Email sign-in is being configured.", 503);
        const email = cleanEmail(req.body.email),
          code = String(randomInt(100000, 1000000)),
          codeHash = digest(email, code);
        await db.transaction(async () => {
          const existing = await db.one(
            "SELECT sent_at FROM login_codes WHERE email=$1",
            [email],
          );
          if (existing && existing.sent_at > clock() - 60000)
            throw new StoreError(
              "Please wait a minute before requesting another code.",
              429,
            );
          await db.exec(
            "INSERT INTO login_codes(email,digest,expires,sent_at) VALUES($1,$2,$3,$4) ON CONFLICT(email) DO UPDATE SET digest=excluded.digest,expires=excluded.expires,sent_at=excluded.sent_at,attempts=0",
            [email, codeHash, clock() + 10 * 60000, clock()],
          );
        });
        try {
          await mailer.sendMail({
            from,
            to: email,
            subject: "Your Adenium Heaven sign-in code",
            text: `Your sign-in code is ${code}. It expires in 10 minutes. Do not share this code. If you did not request it, ignore this email.`,
          });
        } catch {
          await db.exec(
            "DELETE FROM login_codes WHERE email=$1 AND digest=$2",
            [email, codeHash],
          );
          throw new StoreError(
            "The sign-in email could not be sent. Please try again later.",
            503,
          );
        }
        res.json({ ok: true });
      });
      app.post("/api/auth/verify-code", limit(), async (req, res) => {
        if (!auth.ready)
          throw new StoreError("Email sign-in is being configured.", 503);
        const email = cleanEmail(req.body.email),
          code = req.body.code;
        if (typeof code !== "string" || !/^\d{6}$/.test(code))
          throw new StoreError("Enter the six-digit email code.");
        const result = await db.transaction(async () => {
          const row = await db.one("SELECT * FROM login_codes WHERE email=$1", [
            email,
          ]);
          if (!row || row.expires <= clock() || row.attempts >= 5) return null;
          await db.exec(
            "UPDATE login_codes SET attempts=attempts+1 WHERE email=$1",
            [email],
          );
          if (!equal(row.digest, digest(email, code))) return null;
          await db.exec("DELETE FROM login_codes WHERE email=$1", [email]);
          await db.exec(
            "INSERT INTO users(id,email,created) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING",
            [randomUUID(), email, clock()],
          );
          const user = await db.one("SELECT * FROM users WHERE email=$1", [
            email,
          ]);
          const token = await newSession(user.id, 0, req.authSession);
          return { user: publicUser(user), token };
        });
        if (!result)
          throw new StoreError(
            "The code is invalid or expired. Request a new one.",
            401,
          );
        res
          .cookie("ah_session", result.token, {
            ...cookieOptions,
            maxAge: 7 * 86400000,
          })
          .json(result.user);
      });
      const owner = (req, res, next) =>
        req.user?.admin && req.authSession
          ? next()
          : next(new StoreError("Sign in with the owner account.", 403));
      app.post("/api/auth/mfa/setup", owner, limit(), async (req, res) => {
        const result = await db.transaction(async () => {
          const user = await db.one("SELECT * FROM users WHERE id=$1", [
            req.user.id,
          ]);
          if (user.totp_secret) return { enrolled: true };
          const session = await db.one(
            "SELECT * FROM auth_sessions WHERE token_hash=$1",
            [req.authSession],
          );
          let secret;
          if (session.pending_totp && session.pending_expires > clock())
            secret = unseal(session.pending_totp);
          else {
            secret = new OTPAuth.Secret({ size: 20 }).base32;
            await db.exec(
              "UPDATE auth_sessions SET pending_totp=$1,pending_expires=$2 WHERE token_hash=$3",
              [seal(secret), clock() + 10 * 60000, req.authSession],
            );
          }
          return { enrolled: false, uri: totp(secret, user.email).toString() };
        });
        if (result.uri) result.qr = await QRCode.toDataURL(result.uri);
        delete result.uri;
        res.json(result);
      });
      app.post("/api/auth/mfa/verify", owner, limit(), async (req, res) => {
        if (typeof req.body.code !== "string" || !/^\d{6}$/.test(req.body.code))
          throw new StoreError("Enter the six-digit authenticator code.");
        const result = await db.transaction(async () => {
          const user = await db.one("SELECT * FROM users WHERE id=$1", [
              req.user.id,
            ]),
            session = await db.one(
              "SELECT * FROM auth_sessions WHERE token_hash=$1",
              [req.authSession],
            );
          if (
            !session ||
            session.expires <= clock() ||
            session.mfa_attempts >= 10
          )
            return null;
          await db.exec(
            "UPDATE auth_sessions SET mfa_attempts=mfa_attempts+1 WHERE token_hash=$1",
            [req.authSession],
          );
          const sealed =
            user.totp_secret ||
            (session.pending_expires > clock() && session.pending_totp);
          if (!sealed) return null;
          const delta = totp(unseal(sealed), user.email).validate({
            token: req.body.code,
            timestamp: clock(),
            window: 1,
          });
          const step = Math.floor(clock() / 30000) + (delta || 0);
          if (delta === null || step <= user.totp_last_step) return null;
          await db.exec(
            "UPDATE users SET totp_secret=$1,totp_last_step=$2 WHERE id=$3",
            [sealed, step, user.id],
          );
          const until = clock() + 20 * 60000,
            token = await newSession(user.id, until, req.authSession);
          await db.exec(
            "UPDATE auth_sessions SET pending_totp=NULL,pending_expires=0 WHERE user_id=$1",
            [user.id],
          );
          await db.exec(
            "INSERT INTO audit(actor,action,created) VALUES($1,$2,$3)",
            [user.id, "owner:mfa-verified", clock()],
          );
          return { token, user: publicUser({ ...user, mfa_until: until }) };
        });
        if (!result)
          throw new StoreError(
            "Authenticator code is invalid, expired or already used. Sign in again after too many attempts.",
            401,
          );
        res
          .cookie("ah_session", result.token, {
            ...cookieOptions,
            maxAge: 7 * 86400000,
          })
          .json(result.user);
      });
    },
  };
  return auth;
}
