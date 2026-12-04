import { useState } from "react";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function shortDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function isoDay(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Bank sync through SimpleFIN (set up on the server). The server syncs on its
// own every few hours; this is the manual way: pick accounts and a start date,
// sync, and review what came back. onReview takes the transactions to review,
// or nothing for everything the automatic sync is holding.
export default function BankSync({ bank, request, onChange, onReview, disabled }) {
  const [chosen, setChosen] = useState(null); // account ids; null until touched, meaning the saved selection
  const [start, setStart] = useState(null); // YYYY-MM-DD; null until touched, meaning yesterday
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);

  if (!bank) return null;
  if (!bank.connected) {
    return (
      <p className="bg-quiet bg-bank-off">
        Bank sync is off. Set SIMPLEFIN_ACCESS_URL on the server to turn it on.
      </p>
    );
  }

  const accounts = chosen ?? new Set(bank.accounts.filter((a) => a.selected).map((a) => a.id));
  const from = start ?? [isoDay(-1), bank.earliest_from].sort().at(-1);
  const validFrom = !!from && from >= bank.earliest_from && from <= isoDay();
  const ready = accounts.size > 0 && validFrom && !syncing && !disabled;
  const waiting = bank.transactions.length;

  const toggle = (id, on) => {
    const next = new Set(accounts);
    if (on) next.add(id);
    else next.delete(id);
    setChosen(next);
  };

  const syncNow = async () => {
    setError(null);
    setNote(null);
    setSyncing(true);
    try {
      const b = await request("/bank/sync", "POST", { accounts: [...accounts], start: from });
      onChange(b);
      const found = b.transactions.filter((t) => accounts.has(t.account_id) && t.posted >= from);
      if (found.length) onReview(found);
      else setNote(`Nothing new since ${shortDate(from)}.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <section className="bg-import-section bg-bank">
      {bank.last_error && <p className="bg-error">{bank.last_error}</p>}

      {waiting > 0 && (
        <div className="bg-bank-waiting">
          <span>
            {waiting} transaction{waiting === 1 ? "" : "s"} from the automatic sync {waiting === 1 ? "is" : "are"} waiting.
          </span>
          <button className="bg-link" disabled={syncing || disabled} onClick={() => onReview()}>
            Review
          </button>
        </div>
      )}

      <div className="bg-bank-card">
        <div className="bg-bank-accounts" role="group" aria-label="Accounts to sync">
          {bank.accounts.length > 0 ? (
            bank.accounts.map((a) => (
              <label className={`bg-bank-chip ${accounts.has(a.id) ? "is-on" : ""}`} key={a.id}>
                <input
                  type="checkbox"
                  checked={accounts.has(a.id)}
                  disabled={syncing || disabled}
                  onChange={(e) => toggle(a.id, e.target.checked)}
                />
                <span className="bg-bank-chip-name">
                  {a.name}
                  {a.bank && <span className="bg-quiet"> · {a.bank}</span>}
                </span>
                {a.balance !== null && <span className="bg-quiet">{money.format(a.balance)}</span>}
              </label>
            ))
          ) : (
            <p className="bg-quiet">No accounts yet. They show up after the first automatic sync.</p>
          )}
        </div>

        <div className="bg-bank-card-foot">
          <label className="bg-bank-from">
            <span className="bg-quiet">Starting from</span>
            <input
              type="date"
              className="bg-input"
              value={from}
              min={bank.earliest_from}
              max={isoDay()}
              disabled={syncing || disabled}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <button className="bg-btn" disabled={!ready} onClick={syncNow}>
            {syncing ? "Syncing…" : "Sync transactions"}
          </button>
        </div>
      </div>
      {note && <p className="bg-quiet">{note}</p>}
      {error && <p className="bg-error">{error}</p>}

      {bank.pending.length > 0 && (
        <details className="bg-bank-pending">
          <summary>
            {bank.pending.length} pending
            <span className="bg-quiet">· not counted until they post</span>
          </summary>
          {bank.pending.map((t) => (
            <div className="bg-bank-row" key={t.id}>
              <span className="bg-date">{shortDate(t.transacted || t.posted)}</span>
              <span className="bg-bank-desc">{t.description || t.payee}</span>
              <span className="bg-amount">{money.format(t.amount)}</span>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
