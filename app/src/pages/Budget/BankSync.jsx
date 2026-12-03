import { useState } from "react";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function shortDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function ago(when) {
  if (!when) return "never";
  const minutes = Math.round((Date.now() - new Date(when).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  return new Date(when).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// Bank sync through SimpleFIN (set up on the server), and what's waiting to import.
export default function BankSync({ bank, request, onChange, onReview }) {
  const [busy, setBusy] = useState(null); // "sync" | "settings"
  const [error, setError] = useState(null);

  const run = async (what, fn) => {
    setError(null);
    setBusy(what);
    try {
      onChange(await fn());
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  if (!bank) return null;
  if (!bank.connected) {
    return (
      <p className="bg-quiet bg-bank-off">
        Bank sync is off. Set SIMPLEFIN_ACCESS_URL on the server to turn it on.
      </p>
    );
  }

  const count = bank.transactions.length;
  const toggleAccount = (id, on) => {
    const ids = bank.accounts.filter((a) => (a.id === id ? on : a.selected)).map((a) => a.id);
    run("settings", () => request("/bank/settings", "PUT", { accounts: ids }));
  };

  return (
    <section className="bg-import-section bg-bank">
      <h3>Bank sync</h3>
      <p className="bg-quiet">
        Synced {ago(bank.last_synced_at)}
        {bank.syncing && ", syncing now"}. It checks every few hours; SimpleFIN gets new transactions from the bank about once a
        day.
      </p>
      {bank.last_error && <p className="bg-error">{bank.last_error}</p>}

      <div className="bg-bank-actions">
        {count > 0 ? (
          <button className="bg-btn" onClick={onReview}>
            Review {count} new transaction{count === 1 ? "" : "s"}
          </button>
        ) : (
          <span className="bg-quiet">Nothing new to import.</span>
        )}
        <button className="bg-link" disabled={!!busy} onClick={() => run("sync", () => request("/bank/sync", "POST"))}>
          {busy === "sync" ? "Syncing…" : "Sync now"}
        </button>
      </div>

      {bank.pending.length > 0 && (
        <div className="bg-bank-pending">
          <p className="bg-quiet">Pending, and not counted until they post:</p>
          {bank.pending.map((t) => (
            <div className="bg-bank-row" key={t.id}>
              <span className="bg-date">{shortDate(t.transacted || t.posted)}</span>
              <span className="bg-bank-desc">{t.description || t.payee}</span>
              <span className="bg-amount">{money.format(t.amount)}</span>
            </div>
          ))}
        </div>
      )}

      {bank.accounts.length > 0 && (
        <div className="bg-bank-accounts">
          <p className="bg-quiet">Accounts to sync:</p>
          {bank.accounts.map((a) => (
            <label className="bg-bank-row" key={a.id}>
              <input
                type="checkbox"
                checked={a.selected}
                disabled={!!busy}
                onChange={(e) => toggleAccount(a.id, e.target.checked)}
              />
              <span className="bg-bank-desc">
                {a.name}
                {a.bank && <span className="bg-quiet"> · {a.bank}</span>}
              </span>
              {a.balance !== null && <span className="bg-amount bg-quiet">{money.format(a.balance)}</span>}
            </label>
          ))}
        </div>
      )}

      <label className="bg-bank-from">
        <span className="bg-quiet">Import transactions from</span>
        <input
          type="date"
          className="bg-input"
          value={bank.sync_from}
          min={bank.earliest_from}
          max={today()}
          disabled={!!busy}
          onChange={(e) => {
            // Half-typed dates come through as odd years; only save real ones.
            const v = e.target.value;
            if (v && v >= bank.earliest_from && v <= today()) {
              run("settings", () => request("/bank/settings", "PUT", { sync_from: v }));
            }
          }}
        />
      </label>
      <p className="bg-quiet">Keep this after your last imported statement, so nothing is counted twice.</p>
      {error && <p className="bg-error">{error}</p>}
    </section>
  );
}
