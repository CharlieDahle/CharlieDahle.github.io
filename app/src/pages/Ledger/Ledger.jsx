import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAppStore } from "../../stores";
import SignIn from "../Budget/SignIn";
import SortStack from "../Budget/SortStack";
import { colorOf } from "../Budget/palette";
import SearchBar from "./SearchBar";
import { CustomEditor, TransactionEditor } from "./Editors";
import LedgerTable from "./LedgerTable";
import BankName from "./BankName";
import { currentMonth, longDate, matches, money, monthName, NO_FILTERS, shiftMonth, shortDate, signed, sumCents, today } from "./ledger";
import "../Budget/Budget.css";
import "./Ledger.css";

// What actually happened in the checking account, plus custom expenses that
// never touch it. Bank transactions can be renamed and sorted, never deleted.

const API = `${import.meta.env.VITE_API_URL || "https://api.charliedahle.me"}/api/budget`;
// Who can use it; the server checks this too.
const USERS = ["charlie"];
const VIEWS = [
  ["category", "By category"],
  ["date", "By date"],
  ["table", "Table"],
];
const VIEW_KEY = "ledger.view";

export default function Ledger() {
  const { user, token, isAuthInitialized, logout } = useAppStore((s) => s.auth);
  if (!isAuthInitialized) return <div className="bg-page" />;
  if (!token || !USERS.includes(user?.username)) {
    return <SignIn title="Ledger" allowed={USERS} signedInAs={token ? user?.username : null} onSwitch={logout} />;
  }
  return <LedgerApp token={token} onSignOut={logout} />;
}

// Bank transactions and custom expenses as one list, newest first.
function toItems(data) {
  const names = new Map(data.categories.map((c) => [c.id, c.name]));
  const bank = data.transactions.map((t) => ({
    ...t,
    key: t.id,
    custom: false,
    type: t.transfer ? "transfer" : t.amount > 0 ? "in" : "spent",
    category: names.get(t.category_id) || "",
  }));
  const custom = data.custom.map((c) => ({
    ...c,
    key: `c${c.id}`,
    custom: true,
    type: "spent",
    amount: -c.amount,
    bank_text: "",
    category: names.get(c.category_id) || "",
  }));
  return [...bank, ...custom].sort((a, b) => b.date.localeCompare(a.date));
}

function LedgerApp({ token, onSignOut }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [month, setMonth] = useState(currentMonth);
  const [scope, setScope] = useState("month"); // month | all
  const [filters, setFilters] = useState(NO_FILTERS);
  const [view, setView] = useState(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    return VIEWS.some(([id]) => id === saved) ? saved : "category";
  });
  const [editing, setEditing] = useState(null); // an item's key, or "new"
  const [sorting, setSorting] = useState(null); // { pile, done } while the cards are open
  const [syncing, setSyncing] = useState(false);

  useEffect(() => localStorage.setItem(VIEW_KEY, view), [view]);

  const request = useCallback(
    async (path, method = "GET", body) => {
      const res = await fetch(`${API}${path}`, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.status === 401 || res.status === 403) {
        onSignOut();
        throw new Error("Your session ended. Sign in again.");
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "That didn't save. Try again.");
      return json;
    },
    [token, onSignOut],
  );

  useEffect(() => {
    let cancelled = false;
    request("/ledger")
      .then((d) => !cancelled && setData(d))
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [request]);

  // Every save sends back the whole ledger. True if it worked. They go one at a
  // time, so sorting cards quickly can't save or show things out of order.
  const queue = useRef(Promise.resolve());
  const save = (path, method, body) => {
    const run = async () => {
      setError(null);
      try {
        setData(await request(`/ledger${path}`, method, body));
        return true;
      } catch (e) {
        setError(e.message);
        return false;
      }
    };
    queue.current = queue.current.then(run);
    return queue.current;
  };

  const isSorting = !!sorting;
  useEffect(() => {
    if (!isSorting) return;
    const onKey = (e) => e.key === "Escape" && setSorting(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isSorting]);

  const sync = async () => {
    setError(null);
    setSyncing(true);
    try {
      await request("/bank/sync", "POST", {});
      setData(await request("/ledger"));
    } catch (e) {
      setError(e.message);
    } finally {
      setSyncing(false);
    }
  };

  const items = useMemo(() => (data ? toItems(data) : []), [data]);
  const inScope = useMemo(
    () => (scope === "all" ? items : items.filter((i) => i.date.startsWith(month))),
    [items, scope, month],
  );
  const shown = useMemo(() => inScope.filter((i) => matches(i, filters)), [inScope, filters]);
  const searching = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

  const pick = (item) => setEditing((e) => (e === item.key ? null : item.key));

  // The editor for one item, wherever it's shown.
  const editorFor = (item) =>
    item.custom ? (
      <CustomEditor
        key={item.key}
        initial={item}
        categories={data.categories}
        onSave={async (v) => (await save(`/custom/${item.id}`, "PUT", v)) && setEditing(null)}
        onDelete={async () => (await save(`/custom/${item.id}`, "DELETE")) && setEditing(null)}
        onCancel={() => setEditing(null)}
      />
    ) : (
      <TransactionEditor
        key={item.key}
        item={item}
        count={data.transactions.filter((t) => t.merchant === item.merchant).length}
        categories={data.categories}
        onSave={async (v) => (await save(`/transactions/${item.id}`, "PUT", v)) && setEditing(null)}
        onCancel={() => setEditing(null)}
      />
    );

  // ── Sorting cards: one per merchant with no category, biggest first ──
  const unsorted = inScope.filter((i) => !i.custom && i.type === "spent" && !i.category_id);
  const startSorting = () => {
    const groups = new Map();
    for (const t of unsorted) {
      const g = groups.get(t.merchant) || { merchant: t.merchant, name: t.name, id: t.id, count: 0, total: 0, first: t.date, last: t.date };
      g.count += 1;
      g.total = Math.round((g.total - t.amount) * 100) / 100;
      if (t.date < g.first) g.first = t.date;
      if (t.date > g.last) g.last = t.date;
      groups.set(t.merchant, g);
    }
    setSorting({ pile: [...groups.values()].sort((a, b) => b.total - a.total), done: [] });
  };
  const sortOne = async (group, categoryId) => {
    setSorting((s) => ({ ...s, done: [...s.done, categoryId ? group.id : null] }));
    if (categoryId && !(await save(`/transactions/${group.id}`, "PUT", { category_id: categoryId }))) setSorting(null);
  };
  const unsortOne = async () => {
    const id = sorting.done.at(-1);
    setSorting((s) => ({ ...s, done: s.done.slice(0, -1) }));
    if (id) await save(`/transactions/${id}`, "PUT", { category_id: null });
  };
  const createCategory = async (name) => {
    setError(null);
    try {
      const c = await request("/categories", "POST", { name });
      setData((d) => ({ ...d, categories: [...d.categories, c] }));
      return c;
    } catch (e) {
      setError(e.message);
      return null;
    }
  };

  return (
    <div className="bg-page lg-page">
      <div className="bg-wrap">
        <header className="bg-top">
          <a href="https://charliedahle.me" className="bg-back">
            ← charliedahle.me
          </a>
          <span className="bg-top-actions">
            <Link className="bg-link" to="/budget">
              Budget
            </Link>
            <button className="bg-link" onClick={onSignOut}>
              Sign out
            </button>
          </span>
        </header>

        <div className="bg-heading lg-heading">
          <h1 className="bg-title">Ledger</h1>
          {scope === "all" ? (
            <span className="bg-quiet">All time</span>
          ) : (
            <div className="bg-month">
              <button aria-label="Previous month" onClick={() => setMonth((m) => shiftMonth(m, -1))}>
                ‹
              </button>
              <span>{monthName(month)}</span>
              <button aria-label="Next month" disabled={month >= currentMonth()} onClick={() => setMonth((m) => shiftMonth(m, 1))}>
                ›
              </button>
              {month !== currentMonth() && (
                <button className="bg-link bg-today" onClick={() => setMonth(currentMonth())}>
                  Back to this month
                </button>
              )}
            </div>
          )}
        </div>

        {error && !sorting && <p className="bg-error bg-error-banner">{error}</p>}

        {data && (
          <>
            <Status data={data} syncing={syncing} onSync={sync} />

            <SearchBar
              scope={scope}
              onScope={setScope}
              monthLabel={monthName(month, { month: "long" })}
              filters={filters}
              onFilters={setFilters}
              categories={data.categories}
            />

            <Totals items={shown} searching={searching} />

            {scope === "month" && data.from?.startsWith(month) && !data.from.endsWith("-01") && (
              <p className="lg-note">The bank's history starts {longDate(data.from)}, so this month isn't complete.</p>
            )}

            {unsorted.length > 0 && !searching && (
              <div className="lg-unsorted">
                <span>
                  {unsorted.length} {unsorted.length === 1 ? "needs" : "need"} a category
                </span>
                <button className="bg-link" onClick={startSorting}>
                  Sort
                </button>
              </div>
            )}

            <div className="lg-bar">
              <div className="lg-views" role="group" aria-label="View">
                {VIEWS.map(([id, label]) => (
                  <button key={id} aria-pressed={view === id} onClick={() => setView(id)}>
                    {label}
                  </button>
                ))}
              </div>
              <button className="bg-link" onClick={() => setEditing(editing === "new" ? null : "new")}>
                Add custom expense
              </button>
            </div>

            {editing === "new" && (
              <CustomEditor
                initial={{ name: "", amount: "", date: scope === "all" || month === currentMonth() ? today() : `${month}-01`, category_id: null, recurring: false }}
                categories={data.categories}
                onSave={async (v) => (await save("/custom", "POST", v)) && setEditing(null)}
                onCancel={() => setEditing(null)}
              />
            )}

            {shown.length === 0 ? (
              <p className="lg-empty">{searching ? "Nothing matches." : "Nothing here yet."}</p>
            ) : view === "table" ? (
              <LedgerTable items={shown} editing={editing} onPick={pick} editorFor={editorFor} />
            ) : view === "date" ? (
              <ul className="bg-rows lg-list">
                {shown.map((i) => (
                  <Row key={i.key} item={i} editing={editing === i.key} onPick={pick} editorFor={editorFor} showCategory />
                ))}
              </ul>
            ) : (
              <Groups
                items={shown}
                categories={data.categories}
                openAll={searching}
                editing={editing}
                onPick={pick}
                editorFor={editorFor}
              />
            )}
          </>
        )}
      </div>

      {sorting && (
        <div className="bg-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setSorting(null)}>
          <div className="bg-modal" role="dialog" aria-modal="true" aria-labelledby="lg-sort-title">
            <header className="bg-modal-head">
              <h2 id="lg-sort-title">Sort into categories</h2>
              <button className="bg-link" onClick={() => setSorting(null)}>
                Close
              </button>
            </header>
            <div className="bg-modal-body bg-sort">
              <SortStack
                groups={sorting.pile}
                position={sorting.done.length}
                categories={data.categories}
                onSort={sortOne}
                onUndo={unsortOne}
                onDone={() => setSorting(null)}
                onCreate={createCategory}
                doneText="Done"
              />
              {error && <p className="bg-error">{error}</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Does it match the bank? ───────────────────────────────────────────────────

function ago(iso) {
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso)) / 60000));
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)}h ago`;
  return `${Math.round(minutes / 1440)} days ago`;
}

function Status({ data, syncing, onSync }) {
  const { check, account } = data;
  const since = check.since && shortDate(new Date(check.since).toLocaleDateString("en-CA"));
  const text = {
    ok: "Matches Chase",
    off: `Off from Chase by ${money.format(Math.abs(check.off_by || 0))}`,
    started: "Balance check starts with the next sync",
    waiting: "Not checked against Chase yet",
  }[check.state];

  return (
    <div className="lg-status">
      <span className={`lg-check is-${check.state}`}>{text}</span>
      {account && account.balance !== null && <span>{money.format(account.balance)} in checking</span>}
      {data.synced_at && <span>Synced {ago(data.synced_at)}</span>}
      {data.pending.length > 0 && <span>{data.pending.length} pending, not counted</span>}
      {data.connected && (
        <button className="bg-link" disabled={syncing} onClick={onSync}>
          {syncing ? "Syncing…" : "Sync"}
        </button>
      )}
      {check.state === "off" && (
        <p>
          Since {since}, the balance moved by {money.format(Math.abs(check.off_by))} {check.off_by > 0 ? "more" : "less"} than
          these transactions add up to. A late posting can cause this for a day or so; if it stays, one is missing or doubled.
        </p>
      )}
      {check.opening !== null && check.opening !== undefined && data.from && (
        <details>
          <summary>Check older history</summary>
          These transactions mean you had {money.format(check.opening)} at the start of {longDate(data.from)}. If Chase says the
          same, nothing since then is missing.
        </details>
      )}
      {data.error && <p className="bg-error">{data.error}</p>}
    </div>
  );
}

function Totals({ items, searching }) {
  const of = (type) => sumCents(items.filter((i) => i.type === type)) / 100;
  const moneyIn = of("in");
  const spent = -of("spent");
  const transfers = of("transfer");
  const net = Math.round((moneyIn - spent) * 100) / 100;
  const custom = -sumCents(items.filter((i) => i.custom)) / 100;

  return (
    <dl className="lg-totals">
      {searching && (
        <div>
          <dt>Found</dt>
          <dd>{items.length}</dd>
        </div>
      )}
      <div>
        <dt>In</dt>
        <dd>{money.format(moneyIn)}</dd>
      </div>
      <div>
        <dt>Spent</dt>
        <dd>{money.format(spent)}</dd>
        {custom > 0 && <dd className="lg-sub">{money.format(custom)} of it custom</dd>}
      </div>
      <div>
        <dt>Net</dt>
        <dd className={net < 0 ? "is-negative" : ""}>{signed(net)}</dd>
      </div>
      {transfers !== 0 && (
        <div>
          <dt>Transfers</dt>
          <dd className="bg-quiet">{signed(transfers)}</dd>
        </div>
      )}
    </dl>
  );
}

// ── Lists ─────────────────────────────────────────────────────────────────────

function Row({ item, editing, onPick, editorFor, showCategory }) {
  return (
    <li>
      <div className={`lg-row ${editing ? "is-open" : ""}`} onClick={() => onPick(item)}>
        <span className="bg-date">{shortDate(item.date)}</span>
        <span className="lg-name">
          <BankName item={item} expanded={editing} />
          {item.custom && <span className="lg-tag">custom</span>}
          {item.recurring && <span className="lg-tag">recurring</span>}
        </span>
        <span className="lg-row-category">
          {showCategory && (item.category || (item.type === "transfer" ? "Transfer" : item.type === "in" ? "Money in" : "No category"))}
        </span>
        <span className="bg-amount">{item.type === "spent" ? money.format(-item.amount) : signed(item.amount)}</span>
      </div>
      {editing && editorFor(item)}
    </li>
  );
}

function Groups({ items, categories, openAll, ...row }) {
  const [open, setOpen] = useState(() => new Set());
  const toggle = (key) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const spent = items.filter((i) => i.type === "spent");
  const groups = [
    { key: "none", name: "No category", color: colorOf(null), items: spent.filter((i) => !i.category_id) },
    ...categories.map((c) => ({ key: c.id, name: c.name, color: colorOf(c), items: spent.filter((i) => i.category_id === c.id) })),
    { key: "in", name: "Money in", apart: true, items: items.filter((i) => i.type === "in") },
    { key: "transfer", name: "Transfers", items: items.filter((i) => i.type === "transfer") },
  ].filter((g) => g.items.length);

  return (
    <ul className="bg-rows lg-list">
      {groups.map((g) => {
        // While searching everything found is in view.
        const isOpen = openAll || open.has(g.key);
        const total = sumCents(g.items) / 100;
        return (
          <li key={g.key} className={g.apart ? "lg-apart" : ""}>
            <button className="lg-group" aria-expanded={isOpen} disabled={openAll} onClick={() => toggle(g.key)}>
              <span className={`bg-chevron ${isOpen ? "is-open" : ""}`} aria-hidden="true">
                ›
              </span>
              {g.color && <span className="bg-dot" style={{ background: g.color }} />}
              <span>{g.name}</span>
              <span className="bg-group-count">{g.items.length}</span>
              <span className="bg-amount">{g.key === "in" || g.key === "transfer" ? signed(total) : money.format(-total)}</span>
            </button>
            {isOpen && (
              <ul className="bg-rows bg-group-rows">
                {g.items.map((i) => (
                  <Row key={i.key} item={i} {...row} editing={row.editing === i.key} />
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
