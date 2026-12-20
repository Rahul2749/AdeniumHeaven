// Reports setup without exposing connection strings or credentials.
let ready = true;
const required = [
  "DATABASE_URL",
  "AUTH_SECRET",
  "APP_ORIGIN",
  "SMTP_HOST",
  "MAIL_FROM",
];
const missing = required.filter((key) => !process.env[key]);
console.log(
  `Self-hosted accounts and PostgreSQL: ${missing.length ? `missing ${missing.join(", ")}` : "values present"}`,
);
if (missing.length) ready = false;
if (
  process.env.DATABASE_URL &&
  !/^postgres(?:ql)?:\/\//.test(process.env.DATABASE_URL)
) {
  console.log("DATABASE_URL must be a PostgreSQL connection URL.");
  ready = false;
}
if (
  process.env.AUTH_SECRET &&
  Buffer.from(process.env.AUTH_SECRET, "base64").length !== 32
) {
  console.log("AUTH_SECRET must contain 32 random bytes encoded as base64.");
  ready = false;
}
try {
  const origin = new URL(process.env.APP_ORIGIN);
  if (
    origin.origin !== process.env.APP_ORIGIN ||
    (process.env.NODE_ENV === "production" && origin.protocol !== "https:")
  )
    throw new Error();
} catch {
  console.log(
    "APP_ORIGIN must be the exact site origin, with HTTPS for staging/production and no trailing slash.",
  );
  ready = false;
}
for (const [label, prefix, keys] of [
  [
    "PhonePe",
    "PHONEPE",
    [
      "CLIENT_ID",
      "CLIENT_SECRET",
      "CLIENT_VERSION",
      "WEBHOOK_USERNAME",
      "WEBHOOK_PASSWORD",
    ],
  ],
  ["Cashfree", "CASHFREE", ["CLIENT_ID", "CLIENT_SECRET"]],
]) {
  const enabled = process.env[`${prefix}_CHECKOUT_ENABLED`] === "true";
  const value = process.env[`${prefix}_CHECKOUT_ENABLED`];
  if (value && !["true", "false"].includes(value)) {
    console.log(`Invalid ${prefix}_CHECKOUT_ENABLED.`);
    ready = false;
  }
  console.log(
    `${label} checkout: ${enabled ? "enabled" : "disabled (optional for staging)"}`,
  );
  if (enabled) {
    const absent = keys
      .map((key) => `${prefix}_${key}`)
      .filter((key) => !process.env[key]);
    if (absent.length) {
      console.log(`${label}: missing ${absent.join(", ")}`);
      ready = false;
    }
  }
}
if (
  !["sandbox", "production"].includes(process.env.PAYMENT_MODE || "sandbox")
) {
  console.log("Invalid PAYMENT_MODE.");
  ready = false;
}
const storageKeys = [
  "TIGRIS_BUCKET",
  "TIGRIS_ACCESS_KEY_ID",
  "TIGRIS_SECRET_ACCESS_KEY",
];
const count = storageKeys.filter((key) => process.env[key]).length;
console.log(
  `Tigris: ${count === 3 ? "values present" : "not configured; local product photographs remain available"}`,
);
if (count && count !== 3) {
  console.log("Complete all Tigris credentials or leave them all empty.");
  ready = false;
}
console.log(
  "Next: npm run db:setup; npm run admin:create -- --email OWNER_EMAIL. Test email login, MFA, reviews and replies on staging. Keep checkout closed until payment testing is complete.",
);
console.log(
  "Deploy the built app and API behind HTTPS on Ubuntu. PostgreSQL needs persistent storage and scheduled backups. Keep AUTH_SECRET backed up with the database; it protects authenticator enrolments.",
);
if (!ready) process.exitCode = 1;
