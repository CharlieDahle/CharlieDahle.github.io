// Dates, money and search for the ledger page.

export const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const signed = (n) => `${n < 0 ? "−" : "+"}${money.format(Math.abs(n))}`;
export const sumCents = (items) => items.reduce((s, i) => s + Math.round(i.amount * 100), 0);

const pad = (n) => String(n).padStart(2, "0");
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const currentMonth = () => today().slice(0, 7);
export function shiftMonth(month, delta) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
const format = (iso, opts) => {
  const [y, m, d = 1] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", opts);
};
export const monthName = (month, opts = { month: "long", year: "numeric" }) => format(month, opts);
// The year only when it isn't this one.
export const shortDate = (iso) =>
  format(iso, { month: "short", day: "numeric", ...(iso.slice(0, 4) !== today().slice(0, 4) && { year: "numeric" }) });
export const longDate = (iso) => format(iso, { month: "short", day: "numeric", year: "numeric" });

export function ago(iso) {
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso)) / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)}h ago`;
  return `${Math.round(minutes / 1440)} days ago`;
}

// Reads "$1,234.50" as 1234.5. Blank or junk becomes NaN.
export function parseMoney(text) {
  const cleaned = String(text).replace(/[$,\s]/g, "");
  return cleaned === "" ? NaN : Number(cleaned);
}

// ── Search ────────────────────────────────────────────────────────────────────
export const NO_FILTERS = { text: "", from: "", to: "", min: "", max: "", category: "", type: "", source: "", recurring: false };

const plain = (s) => s.toLowerCase().replace(/['’]/g, "");

export function matches(item, f) {
  if (f.text.trim()) {
    // Every word has to be somewhere: the name, the bank's own text, the category or the amount.
    const amount = Math.abs(item.amount).toFixed(2);
    const all = plain(`${item.name} ${item.bank_text} ${item.category} ${amount} ${money.format(Math.abs(item.amount))}`);
    if (!plain(f.text).split(/\s+/).filter(Boolean).every((w) => all.includes(w))) return false;
  }
  if (f.from && item.date < f.from) return false;
  if (f.to && item.date > f.to) return false;
  const size = Math.abs(item.amount);
  const min = parseMoney(f.min);
  const max = parseMoney(f.max);
  if (Number.isFinite(min) && size < min) return false;
  if (Number.isFinite(max) && size > max) return false;
  if (f.category === "none" && (item.category_id || item.type !== "spent")) return false;
  if (f.category && f.category !== "none" && item.category_id !== Number(f.category)) return false;
  if (f.type && item.type !== f.type) return false;
  if (f.source && item.custom !== (f.source === "custom")) return false;
  if (f.recurring && !item.recurring) return false;
  return true;
}
