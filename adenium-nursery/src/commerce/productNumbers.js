// Keep text drafts in the editor. Convert once on save, with exact paise math.
export function productNumbers(draft, type) {
  const amount = draft.price.trim();
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(amount))
    throw new Error("Enter a price with up to two decimal places.");
  const [rupees = "0", fraction = ""] = amount.split(".");
  const price = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(price) || price > 100000000)
    throw new Error("Price must be between ₹0 and ₹10,00,000.");
  const result = { price };
  for (const [key, label, max] of [
    ["discount", "Discount", 90],
    ["stock", "Available stock", type === "exact" ? 1 : 10000],
  ]) {
    const text = draft[key].trim();
    const number = Number(text);
    if (!/^\d+$/.test(text) || !Number.isSafeInteger(number) || number > max)
      throw new Error(`${label} must be a whole number between 0 and ${max}.`);
    result[key] = number;
  }
  return result;
}
