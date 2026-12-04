import { useEffect, useState } from "react";
import { readPdf, parseStatement, toBudgetItems, fromBank } from "./chaseStatement";
import SortStack from "./SortStack";
import BankSync from "./BankSync";
import ColumnHeads from "./ImportColumns";
import { useColumns } from "./useColumns";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const cents = (n) => Math.round(n * 100);

function shortDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function longDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// Words that say nothing about which merchant it is.
const FILLER = new Set(["the", "inc", "llc", "store", "com", "card", "payment", "purchase", "and", "monthly", "subscription"]);
const words = (s) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !FILLER.has(w));
const namesMatch = (a, b) => {
  const wa = words(a);
  return words(b).some((w) => wa.includes(w));
};

// Picks the recurring item a charge most likely belongs to, or null.
function findRecurring(charge, rule, recurring) {
  if (rule) {
    // You've imported this merchant before; trust that choice.
    return recurring.some((r) => r.id === rule.recurring_id) ? rule.recurring_id : null;
  }
  const byName = recurring.filter((r) => namesMatch(r.name, charge.name));
  const exact = byName.find((r) => cents(r.amount) === cents(charge.amount));
  if (exact) return exact.id;
  if (charge.chaseRecurring) {
    const sameAmount = recurring.filter((r) => cents(r.amount) === cents(charge.amount));
    if (sameAmount.length === 1) return sameAmount[0].id;
  }
  return byName.length === 1 ? byName[0].id : null;
}

// Uncategorized charges, one pile entry per merchant, biggest first.
function pileOf(rows, isRecurring) {
  const groups = new Map();
  for (const r of rows) {
    if (!r.include || r.category_id || isRecurring(r)) continue;
    const g = groups.get(r.merchant) || { merchant: r.merchant, name: r.name, count: 0, total: 0, first: r.date, last: r.date };
    g.count += 1;
    g.total = Math.round((g.total + r.amount) * 100) / 100;
    if (r.date < g.first) g.first = r.date;
    if (r.date > g.last) g.last = r.date;
    groups.set(r.merchant, g);
  }
  return [...groups.values()].sort((a, b) => b.total - a.total);
}

const BANK_LABEL = "Bank sync: ";

// [width key, header] for each review table.
const CHARGE_COLUMNS = [
  ["date", "Date"],
  ["name", "Charge"],
  ["recurring", "Recurring expense"],
  ["amount", "Amount"],
  ["resolve", "If it's different"],
];
const EXPENSE_COLUMNS = [
  ["date", "Date"],
  ["name", "Name"],
  ["category", "Category"],
  ["amount", "Amount"],
];
const MONEY_COLUMNS = [
  ["date", "Date"],
  ["name", "Name"],
  ["amount", "Amount"],
];

export default function ImportStatement({
  recurring,
  categories,
  request,
  bank,
  onBankChange,
  startWithBank,
  onCategoryAdded,
  onImported,
  onUndone,
  onClose,
}) {
  const [phase, setPhase] = useState("pick"); // pick → reading → sort → review → saving
  const [error, setError] = useState(null);
  const [statement, setStatement] = useState(null);
  const [rows, setRows] = useState([]); // expenses and recurring charges
  const [deposits, setDeposits] = useState([]);
  const [skipped, setSkipped] = useState(0);
  const [past, setPast] = useState([]);
  const [confirming, setConfirming] = useState(null);
  const [pile, setPile] = useState([]); // charges to sort by hand
  const [sorted, setSorted] = useState([]); // for each sorted pile entry, the rows it changed
  const columns = useColumns();
  const [tab, setTab] = useState(bank?.connected === false ? "statement" : "bank"); // bank | statement

  useEffect(() => {
    request("/imports")
      .then((r) => setPast(r.imports))
      .catch(() => {});
  }, [request]);

  const undo = async (id) => {
    setError(null);
    try {
      await request(`/imports/${id}/undo`, "POST");
      setPast((p) => p.filter((i) => i.id !== id));
      setConfirming(null);
      onUndone();
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && phase !== "saving" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [phase, onClose]);

  // A statement PDF, or the transactions bank sync is holding. Either way the
  // rest is the same: sort what isn't known yet, review, import.
  const readPdfFile = (file) => file && load(async () => parseStatement(await readPdf(file)));
  // Everything the automatic sync is holding, or just what a manual sync brought back.
  const readBank = (transactions = bank.transactions) => load(async () => fromBank(transactions));

  const load = async (getStatement) => {
    setError(null);
    setPhase("reading");
    try {
      const st = await getStatement();
      const items = await toBudgetItems(st);
      const all = [...items.expenses, ...items.money];
      const merchants = [...new Set(items.expenses.filter((e) => e.share).map((e) => e.merchant))];
      const preview = await request("/import/preview", "POST", { fingerprints: all.flatMap((i) => i.fingerprints), merchants });

      const done = new Set(preview.imported);
      const isDone = (i) => i.fingerprints.every((f) => done.has(f));
      const rules = new Map(preview.rules.map((r) => [r.merchant, r]));

      // Your own past choice wins; otherwise the shared list's guess; otherwise it goes in the pile.
      const newRows = items.expenses
        .filter((e) => !isDone(e))
        .map((e, i) => {
          const rule = rules.get(e.merchant);
          const guess = e.share ? preview.suggestions[e.merchant] : undefined;
          return {
            ...e,
            key: `e${i}`,
            include: true,
            name: rule?.name || e.name,
            category_id: rule?.category_id || guess || null,
            guessed: !rule?.category_id && !!guess,
            recurringId: findRecurring(e, rule, recurring),
            resolve: "keep",
          };
        });

      setSkipped(all.filter(isDone).length);
      setStatement(st);
      setRows(newRows);
      setDeposits(items.money.filter((m) => !isDone(m)).map((m, i) => ({ ...m, key: `m${i}`, include: true })));
      startSorting(newRows);
    } catch (e) {
      console.error(e);
      setError(e.message || "Couldn't read those transactions.");
      setPhase("pick");
    }
  };

  // Opened from "Review new transactions": go straight to them.
  useEffect(() => {
    if (startWithBank && bank?.transactions?.length) readBank();
    // Only when the window opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const updateDeposit = (key, patch) => setDeposits((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const recurringFor = (row) => recurring.find((r) => r.id === row.recurringId);

  const charges = rows.filter((r) => recurringFor(r));
  const expenses = rows.filter((r) => !recurringFor(r));
  const uncategorized = expenses.filter((r) => r.include && !r.category_id).length;
  const guessed = expenses.filter((r) => r.include && r.guessed).length;

  // Opens the pile if anything needs sorting, otherwise goes straight to review.
  function startSorting(from) {
    const next = pileOf(from, (r) => recurring.some((x) => x.id === r.recurringId));
    setPile(next);
    setSorted([]);
    setPhase(next.length ? "sort" : "review");
  }

  const sortOne = (group, categoryId) => {
    const keys = categoryId
      ? rows.filter((r) => r.merchant === group.merchant && !r.category_id && !recurringFor(r)).map((r) => r.key)
      : [];
    if (keys.length) setRows((rs) => rs.map((r) => (keys.includes(r.key) ? { ...r, category_id: categoryId } : r)));
    setSorted((s) => [...s, keys]);
    if (sorted.length + 1 >= pile.length) setTimeout(() => setPhase("review"), 250);
  };

  const unsortOne = () => {
    const keys = sorted[sorted.length - 1] || [];
    setRows((rs) => rs.map((r) => (keys.includes(r.key) ? { ...r, category_id: null } : r)));
    setSorted((s) => s.slice(0, -1));
  };

  const createCategory = async (name) => {
    setError(null);
    try {
      const category = await request("/categories", "POST", { name });
      onCategoryAdded(category);
      return category;
    } catch (e) {
      setError(e.message);
      return null;
    }
  };

  // Everything the import will save, built from the choices on screen.
  const plan = () => {
    const out = {
      label: `${statement.source === "bank" ? BANK_LABEL : ""}${longDate(statement.start)} to ${longDate(statement.end)}`,
      expenses: [],
      money: [],
      recurringUpdates: [],
      rules: [],
      fingerprints: [],
    };
    out.fingerprints = [...rows, ...deposits].flatMap((r) => r.fingerprints);

    for (const row of rows) {
      const rec = recurringFor(row);
      const expense = { name: row.name.trim(), amount: row.amount, category_id: row.category_id, spent_on: row.date };
      if (rec) {
        const diff = cents(row.amount) - cents(rec.amount);
        if (diff !== 0 && row.resolve === "update") out.recurringUpdates.push({ id: rec.id, amount: row.amount });
        if (diff > 0 && row.resolve === "extra") {
          out.expenses.push({ ...expense, name: `${rec.name} (extra)`, amount: diff / 100, category_id: rec.category_id });
        }
        if (row.resolve === "separate") out.expenses.push(expense);
        out.rules.push({
          merchant: row.merchant,
          name: expense.name,
          category_id: row.category_id,
          recurring_id: row.resolve === "separate" ? null : rec.id,
          share: row.share,
        });
      } else if (row.include) {
        out.expenses.push(expense);
        out.rules.push({
          merchant: row.merchant,
          name: expense.name,
          category_id: row.category_id,
          recurring_id: null,
          share: row.share,
        });
      }
    }
    for (const d of deposits) {
      if (d.include) out.money.push({ name: d.name.trim(), amount: d.amount, happened_on: d.date });
    }
    return out;
  };

  const save = async () => {
    setError(null);
    setPhase("saving");
    try {
      onImported(await request("/import", "POST", plan()));
    } catch (e) {
      setError(e.message);
      setPhase("review");
    }
  };

  // Bank imports are saved with a "Bank sync: " label; everything else came from a statement.
  const tabPast = past.filter((i) => i.label.startsWith(BANK_LABEL) === (tab === "bank"));

  const chargeLayout = columns.layout(CHARGE_COLUMNS.map(([k]) => k));
  const expenseLayout = columns.layout(
    EXPENSE_COLUMNS.map(([k]) => k),
    { check: true },
  );
  const moneyLayout = columns.layout(
    MONEY_COLUMNS.map(([k]) => k),
    { check: true },
  );

  const counts = (() => {
    if (phase !== "review" && phase !== "saving") return null;
    const p = plan();
    return { expenses: p.expenses.length, money: p.money.length };
  })();

  return (
    <div className="bg-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && phase !== "saving" && onClose()}>
      <div className="bg-modal" role="dialog" aria-modal="true" aria-labelledby="bg-import-title">
        <header className="bg-modal-head">
          <h2 id="bg-import-title">Import transactions</h2>
          <button className="bg-link" onClick={onClose} disabled={phase === "saving"}>
            Close
          </button>
        </header>

        {(phase === "pick" || phase === "reading") && (
          <div className="bg-import-pick">
            <div className="bg-tabs" role="tablist">
              {[
                ["bank", "Bank sync"],
                ["statement", "Chase statement"],
              ].map(([id, name]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={tab === id}
                  className={`bg-tab ${tab === id ? "is-active" : ""}`}
                  disabled={phase === "reading"}
                  onClick={() => {
                    setTab(id);
                    setError(null);
                  }}
                >
                  {name}
                </button>
              ))}
            </div>

            {tab === "bank" ? (
              <BankSync
                bank={bank}
                request={request}
                onChange={onBankChange}
                onReview={readBank}
                disabled={phase === "reading"}
              />
            ) : (
              <label className="bg-btn bg-file-btn">
                {phase === "reading" ? "Reading…" : "Choose statement PDF"}
                <input
                  type="file"
                  accept="application/pdf"
                  disabled={phase === "reading"}
                  onChange={(e) => readPdfFile(e.target.files[0])}
                />
              </label>
            )}
            {error && <p className="bg-error">{error}</p>}

            {tabPast.length > 0 && (
              <section className="bg-import-section bg-past">
                <h3>Past imports</h3>
                {tabPast.map((i) => (
                  <div className="bg-past-row" key={i.id}>
                    <span>{i.label.replace(BANK_LABEL, "")}</span>
                    <span className="bg-quiet">
                      {i.expenses + i.money} items, imported{" "}
                      {new Date(i.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    </span>
                    {confirming === i.id ? (
                      <span className="bg-past-confirm">
                        <span className="bg-quiet">Remove everything it added?</span>
                        <button className="bg-link is-danger" onClick={() => undo(i.id)}>
                          Undo import
                        </button>
                        <button className="bg-link" onClick={() => setConfirming(null)}>
                          Keep
                        </button>
                      </span>
                    ) : (
                      <button className="bg-link" onClick={() => setConfirming(i.id)}>
                        Undo
                      </button>
                    )}
                  </div>
                ))}
              </section>
            )}
          </div>
        )}

        {phase === "sort" && (
          <div className="bg-modal-body bg-sort">
            <SortStack
              groups={pile}
              position={sorted.length}
              categories={categories}
              onSort={sortOne}
              onUndo={unsortOne}
              onDone={() => setPhase("review")}
              onCreate={createCategory}
            />
            {error && <p className="bg-error">{error}</p>}
          </div>
        )}

        {(phase === "review" || phase === "saving") && (
          <>
            <div className="bg-modal-body">
              <p className="bg-import-summary">
                {longDate(statement.start)} to {longDate(statement.end)}: {statement.count} transactions
                {statement.source === "bank" ? (
                  <span className="bg-quiet"> from bank sync.</span>
                ) : statement.verified ? (
                  <span className="bg-quiet">, and every line adds up to the statement's balances.</span>
                ) : (
                  <span className="bg-error">. Some lines don't add up to the statement's balances, so check the amounts.</span>
                )}
                {skipped > 0 && <span className="bg-quiet"> {skipped} already imported and skipped.</span>}
              </p>

              {charges.length > 0 && (
                <section className="bg-import-section">
                  <h3>Recurring charges</h3>
                  <p className="bg-quiet">These are already counted by your monthly expenses, so they won't be added again.</p>
                  <div className="bg-import-table">
                    <ColumnHeads columns={CHARGE_COLUMNS} style={chargeLayout} onResize={columns.resize} />
                    {charges.map((row) => {
                      const rec = recurringFor(row);
                      const diff = cents(row.amount) - cents(rec.amount);
                      return (
                        <div className="bg-import-row is-charge" key={row.key} style={chargeLayout}>
                          <span className="bg-date">{shortDate(row.date)}</span>
                          <span className="bg-import-name" title={row.name}>
                            {row.name}
                          </span>
                          <select
                            className="bg-input"
                            value={row.recurringId}
                            aria-label="Recurring expense"
                            onChange={(e) => update(row.key, { recurringId: e.target.value ? Number(e.target.value) : null })}
                          >
                            {recurring.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name}
                              </option>
                            ))}
                            <option value="">Not recurring</option>
                          </select>
                          <span className="bg-amount">{money.format(row.amount)}</span>
                          {diff === 0 ? (
                            <span className="bg-quiet">Matches</span>
                          ) : (
                            <select
                              className="bg-input"
                              value={row.resolve}
                              aria-label="What to do about the different amount"
                              onChange={(e) => update(row.key, { resolve: e.target.value })}
                            >
                              <option value="keep">Keep {money.format(rec.amount)}{diff > 0 ? ", ignore the rest" : ""}</option>
                              {diff > 0 && <option value="extra">Keep {money.format(rec.amount)}, add the extra {money.format(diff / 100)}</option>}
                              <option value="update">Change recurring to {money.format(row.amount)}</option>
                              <option value="separate">Add as its own expense</option>
                            </select>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              <section className="bg-import-section">
                <h3>
                  Expenses
                  {guessed > 0 && <span className="bg-quiet bg-h3-note">{guessed} sorted automatically</span>}
                  {uncategorized > 0 && (
                    <span className="bg-quiet bg-h3-note">
                      {uncategorized} in General.{" "}
                      <button className="bg-link" onClick={() => startSorting(rows)}>
                        Sort them
                      </button>
                    </span>
                  )}
                </h3>
                {expenses.length === 0 && <p className="bg-quiet">No new expenses.</p>}
                {expenses.length > 0 && (
                  <div className="bg-import-table">
                    <ColumnHeads columns={EXPENSE_COLUMNS} style={expenseLayout} check onResize={columns.resize} />
                    {expenses.map((row) => (
                      <div className={`bg-import-row ${row.include ? "" : "is-off"}`} key={row.key} style={expenseLayout}>
                        <input
                          type="checkbox"
                          checked={row.include}
                          aria-label={`Import ${row.name}`}
                          onChange={(e) => update(row.key, { include: e.target.checked })}
                        />
                        <span className="bg-date">{shortDate(row.date)}</span>
                        <input
                          className="bg-input"
                          value={row.name}
                          aria-label="Name"
                          onChange={(e) => update(row.key, { name: e.target.value })}
                        />
                        <select
                          className={`bg-input ${row.category_id ? "" : "is-unlabeled"} ${row.guessed ? "is-guessed" : ""}`}
                          value={row.category_id ?? ""}
                          aria-label="Category"
                          title={row.guessed ? "Sorted automatically" : undefined}
                          onChange={(e) => {
                            const v = e.target.value;
                            if (v.startsWith("r:")) update(row.key, { recurringId: Number(v.slice(2)) });
                            else update(row.key, { category_id: v ? Number(v) : null, guessed: false });
                          }}
                        >
                          <option value="">General</option>
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                          {recurring.length > 0 && (
                            <optgroup label="It's a recurring expense">
                              {recurring.map((r) => (
                                <option key={r.id} value={`r:${r.id}`}>
                                  {r.name}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                        <span className="bg-amount">{money.format(row.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {deposits.length > 0 && (
                <section className="bg-import-section">
                  <h3>Deposits &amp; transfers</h3>
                  <div className="bg-import-table">
                    <ColumnHeads columns={MONEY_COLUMNS} style={moneyLayout} check onResize={columns.resize} />
                    {deposits.map((d) => (
                      <div className={`bg-import-row is-money ${d.include ? "" : "is-off"}`} key={d.key} style={moneyLayout}>
                        <input
                          type="checkbox"
                          checked={d.include}
                          aria-label={`Import ${d.name}`}
                          onChange={(e) => updateDeposit(d.key, { include: e.target.checked })}
                        />
                        <span className="bg-date">{shortDate(d.date)}</span>
                        <input
                          className="bg-input"
                          value={d.name}
                          aria-label="Name"
                          onChange={(e) => updateDeposit(d.key, { name: e.target.value })}
                        />
                        <span className="bg-amount">
                          {d.amount > 0 ? "+" : "−"}
                          {money.format(Math.abs(d.amount))}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>

            <footer className="bg-modal-foot">
              {error && <span className="bg-error">{error}</span>}
              <span className="bg-spacer" />
              <button className="bg-btn" onClick={save} disabled={phase === "saving" || rows.some((r) => !r.name.trim())}>
                {phase === "saving"
                  ? "Importing…"
                  : `Import ${counts.expenses + counts.money} item${counts.expenses + counts.money === 1 ? "" : "s"}`}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
