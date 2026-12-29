import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useAppStore } from "../../stores";
import LoadingBar from "../../components/LoadingBar/LoadingBar";
import SignIn from "../Budget/SignIn";
import SortStack from "../Budget/SortStack";
import { colorOf } from "../Budget/palette";
import { PHONE, useMedia } from "../Budget/useMedia";
import SearchBar from "./SearchBar";
import { CustomEditor, TransactionEditor } from "./Editors";
import LedgerTable from "./LedgerTable";
import { BalanceCheck, BalanceProblem } from "./BalanceCheck";
import BankName from "./BankName";
import MonthSteps from "./MonthSteps";
import PageTop from "./PageTop";
import Tip from "./Tip";
import { useRequest } from "./useRequest";
import { ago, currentMonth, longDate, matches, money, monthName, NO_FILTERS, shortDate, signed, sumCents, today } from "./ledger";
import "@fontsource-variable/archivo/wdth.css";
import "../Budget/Budget.css";
import "./Ledger.css";

// What actually happened in the checking account, plus custom expenses that
// never touch it. Bank transactions can be renamed and sorted, never deleted.

// Who can use it; the server checks this too.
const USERS = ["charlie"];
const VIEWS = [
  ["category", "By category"],
  ["date", "By date"],
  ["table", "Table"],
];
const VIEW_KEY = "ledger.view";
const PENDING_KEY = "ledger.countPending";

export default function Ledger() {
  const { user, token, isAuthInitialized, logout } = useAppStore((s) => s.auth);
  if (!isAuthInitialized) return <div className="bg-page lg-page" />;
  if (!token || !USERS.includes(user?.username)) {
    return <SignIn title="Ledger" allowed={USERS} className="lg-page" signedInAs={token ? user?.username : null} onSwitch={logout} />;
  }
  return <LedgerApp token={token} onSignOut={logout} />;
}

// Bank transactions and custom expenses as one list, newest first. Pending
// charges can still change or vanish, so they're only in it when asked for.
function toItems(data, countPending) {
  const names = new Map(data.categories.map((c) => [c.id, c.name]));
  const bank = [...data.transactions, ...(countPending ? data.pending : [])].map((t) => ({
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
    pending: false,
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
  // The table is too wide for a phone, so there it shows as the list by date.
  const phone = useMedia(PHONE);
  const views = phone ? VIEWS.filter(([id]) => id !== "table") : VIEWS;
  const viewing = phone && view === "table" ? "date" : view;
  const [editing, setEditing] = useState(null); // an item's key, or "new"
  const [sorting, setSorting] = useState(null); // { pile, done } while the cards are open
  const [syncing, setSyncing] = useState(false);

  const [countPending, setCountPending] = useState(() => localStorage.getItem(PENDING_KEY) === "yes");


  useEffect(() => localStorage.setItem(VIEW_KEY, view), [view]);
  useEffect(() => localStorage.setItem(PENDING_KEY, countPending ? "yes" : "no"), [countPending]);

  const request = useRequest(token, onSignOut);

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

  const items = useMemo(() => (data ? toItems(data, countPending) : []), [data, countPending]);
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
  // Pending ones wait: the bank often words them differently once they post.
  const unsorted = inScope.filter((i) => !i.custom && !i.pending && i.type === "spent" && !i.category_id);
  const startSorting = () => {
    const groups = new Map();
    for (const t of unsorted) {
      const g = groups.get(t.merchant) || { merchant: t.merchant, name: t.name, id: t.id, bankTexts: [], count: 0, total: 0, first: t.date, last: t.date };
      g.count += 1;
      if (!g.bankTexts.includes(t.bank_text)) g.bankTexts.push(t.bank_text);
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
        {!data && !error && <LoadingBar />}
        <PageTop onSignOut={onSignOut} />

        <div className="lg-head">
          <div className="lg-when">
            <h1>{scope === "all" ? "All time" : monthName(month)}</h1>
            {scope === "month" && <MonthSteps month={month} onMonth={setMonth} />}
          </div>
          {data && <Status data={data} syncing={syncing} onSync={sync} countPending={countPending} onCountPending={setCountPending} />}
        </div>

        {error && !sorting && <p className="bg-error bg-error-banner">{error}</p>}

        {data && (
          <>
            <Totals items={shown} categories={data.categories} searching={searching} />

            {scope === "month" && inScope.length > 0 && data.from > `${month}-01` && (
              <p className="lg-note">The bank's history starts {longDate(data.from)}, so this month isn't complete.</p>
            )}

            <SearchBar
              scope={scope}
              onScope={setScope}
              monthLabel={monthName(month, { month: "long" })}
              filters={filters}
              onFilters={setFilters}
              categories={data.categories}
            >
              <div className="lg-tabs" role="group" aria-label="View">
                {views.map(([id, label]) => (
                  <button key={id} aria-pressed={viewing === id} onClick={() => setView(id)}>
                    {label}
                  </button>
                ))}
              </div>
            </SearchBar>

            <div className="lg-bar">
              {searching ? (
                <span>{shown.length} found</span>
              ) : unsorted.length > 0 ? (
                <span className="lg-unsorted">
                  <mark>
                    {unsorted.length} {unsorted.length === 1 ? "needs" : "need"} a category
                  </mark>
                  <button className="bg-btn" onClick={startSorting}>
                    Sort
                  </button>
                </span>
              ) : (
                <span />
              )}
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
            ) : viewing === "table" ? (
              <LedgerTable items={shown} editing={editing} onPick={pick} editorFor={editorFor} />
            ) : viewing === "date" ? (
              <Days items={shown} editing={editing} onPick={pick} editorFor={editorFor} />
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

function Status({ data, syncing, onSync, countPending, onCountPending }) {
  const { check, account } = data;
  return (
    <div className="lg-status">
      <div>
        {account && account.balance !== null && <strong>{money.format(account.balance)} in checking</strong>}
        <BalanceCheck check={check} />
      </div>
      <div>
        {data.pending.length > 0 && (
          <label className="lg-switch">
            <input type="checkbox" role="switch" checked={countPending} onChange={(e) => onCountPending(e.target.checked)} />
            Count {data.pending.length} pending
          </label>
        )}
        {data.synced_at && <span>Synced {ago(data.synced_at)}</span>}
        {data.connected && (
          <button className="bg-link" disabled={syncing} onClick={onSync}>
            {syncing ? "Syncing…" : "Sync"}
          </button>
        )}
        {check.opening !== null && check.opening !== undefined && data.from && (
          <details>
            <summary>Check older history</summary>
            These transactions mean you had {money.format(check.opening)} at the start of {longDate(data.from)}. If Chase says the
            same, nothing since then is missing.
          </details>
        )}
      </div>
      <BalanceProblem check={check} />
      {data.error && <p className="bg-error">{data.error}</p>}
    </div>
  );
}

function Totals({ items, categories, searching }) {
  const of = (type) => sumCents(items.filter((i) => i.type === type)) / 100;
  const moneyIn = of("in");
  const spent = 0 - of("spent"); // not -of(), which shows nothing spent as "-$0.00"
  const net = Math.round((moneyIn - spent) * 100) / 100;
  // The part of Spent that isn't settled at the bank.
  const partOf = (test) => -sumCents(items.filter((i) => i.type === "spent" && test(i))) / 100;
  const notes = [
    [partOf((i) => i.custom), "custom"],
    [partOf((i) => i.pending), "pending"],
  ].filter(([amount]) => amount > 0);

  return (
    <section className="lg-totals" aria-label="Totals">
      <dl>
        <div>
          <dt>In</dt>
          <dd>{money.format(moneyIn)}</dd>
        </div>
        <div>
          <dt>Spent</dt>
          <dd>
            {notes.length > 0 ? (
              <Tip
                className="lg-asterisk"
                text={`Includes ${notes.map(([amount, what]) => `${money.format(amount)} ${what}`).join(" and ")}`}
              >
                {money.format(spent)}
                <span className="lg-star">*</span>
              </Tip>
            ) : (
              money.format(spent)
            )}
          </dd>
        </div>
        <div>
          <dt>Net</dt>
          <dd className={net < 0 ? "is-negative" : ""}>{signed(net)}</dd>
        </div>
      </dl>
      {/* What came in only means something next to all the spending, not a search's worth. */}
      {!searching && <WhereItWent moneyIn={moneyIn} spent={spent} groups={spentGroups(items, categories)} />}
    </section>
  );
}

// Spending per category, biggest first. The bar and the list both use this, so
// the list reads as the bar's key.
function spentGroups(items, categories) {
  const spent = items.filter((i) => i.type === "spent");
  return [{ id: null, name: "No category" }, ...categories]
    .map((c) => {
      const mine = spent.filter((i) => i.category_id === c.id);
      return { key: c.id ?? "none", name: c.name, color: colorOf(c.id && c), items: mine, total: -sumCents(mine) / 100 };
    })
    .filter((g) => g.items.length)
    .sort((a, b) => b.total - a.total);
}

// One bar as long as what came in, filled by where it went. What's left stays
// empty. Spending more than came in fills it all, with a line where In ran out.
function WhereItWent({ moneyIn, spent, groups }) {
  const full = Math.max(moneyIn, spent);
  if (full <= 0) return null;
  const width = (n) => ({ width: `${(n / full) * 100}%` });
  return (
    <div
      className="lg-went"
      role="img"
      aria-label={`${money.format(spent)} spent of ${money.format(moneyIn)} in: ${groups.map((g) => `${g.name} ${money.format(g.total)}`).join(", ")}`}
    >
      {groups.map((g) => (
        <span key={g.key} title={`${g.name} ${money.format(g.total)}`} style={{ ...width(g.total), background: g.color }} />
      ))}
      {moneyIn > 0 && spent > moneyIn && <i title={`In ran out at ${money.format(moneyIn)}`} style={{ left: `${(moneyIn / full) * 100}%` }} />}
    </div>
  );
}

// ── Lists ─────────────────────────────────────────────────────────────────────

function Row({ item, editing, onPick, editorFor, showCategory, showDate = true }) {
  return (
    <li>
      <div className="lg-row" onClick={() => onPick(item)}>
        <span className="lg-date">{showDate && shortDate(item.date)}</span>
        <span className="lg-name">
          <BankName item={item} expanded={editing} />
          {item.custom && <span className="lg-tag">custom</span>}
          {item.pending && <span className="lg-tag">pending</span>}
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

// Newest first, a band per day, with the date said once.
function Days({ items, editing, ...row }) {
  const days = [];
  for (const i of items) {
    if (days.at(-1)?.date !== i.date) days.push({ date: i.date, items: [] });
    days.at(-1).items.push(i);
  }
  return (
    <ol className="lg-days">
      {days.map((d) => (
        <li key={d.date}>
          <ul>
            {d.items.map((i, n) => (
              <Row key={i.key} item={i} {...row} editing={editing === i.key} showCategory showDate={n === 0} />
            ))}
          </ul>
        </li>
      ))}
    </ol>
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

  const rest = (type) => items.filter((i) => i.type === type);
  const groups = [
    ...spentGroups(items, categories),
    { key: "in", name: "Money in", items: rest("in") },
    { key: "transfer", name: "Transfers", items: rest("transfer") },
  ].filter((g) => g.items.length);

  return (
    <ul className="lg-groups">
      {groups.map((g) => {
        // While searching everything found is in view.
        const isOpen = openAll || open.has(g.key);
        return (
          <li key={g.key} className={g.color ? "" : "is-apart"}>
            <button className="lg-group" aria-expanded={isOpen} disabled={openAll} onClick={() => toggle(g.key)}>
              <span className="lg-swatch" style={{ background: g.color }} />
              <span>{g.name}</span>
              <span className="lg-count">{g.items.length}</span>
              <span className="bg-amount">{g.color ? money.format(g.total) : signed(sumCents(g.items) / 100)}</span>
              <ChevronRight className="lg-chevron" size={18} aria-hidden="true" />
            </button>
            {isOpen && (
              <ul>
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
