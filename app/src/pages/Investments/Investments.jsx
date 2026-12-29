import { useEffect, useState } from "react";
import { useAppStore } from "../../stores";
import { BalanceCheck, BalanceProblem } from "../Ledger/BalanceCheck";
import LoadingBar from "../../components/LoadingBar/LoadingBar";
import SignIn from "../Budget/SignIn";
import PageTop from "../Ledger/PageTop";
import Tip from "../Ledger/Tip";
import { useRequest } from "../Ledger/useRequest";
import { ago, longDate, money, shortDate, signed } from "../Ledger/ledger";
import ValueChart from "./ValueChart";
import "@fontsource-variable/archivo/wdth.css";
import "../Budget/Budget.css";
import "../Ledger/Ledger.css";
import "./Investments.css";

// What the investment and savings accounts are worth, and how much of that is
// money put in versus growth. Read-only: everything here comes from the bank sync.

// Who can use it; the server checks this too.
const USERS = ["charlie"];
const RECENT = 12;
const TABS = [
  ["all", "All"],
  ["investments", "Investments"],
  ["savings", "Savings"],
];
const TAB_KEY = "investments.tab";

const KINDS = {
  in: "Deposit",
  out: "Withdrawal",
  earned: "Earned",
  fee: "Fee",
  trade: "Trade",
  other: "",
};
const sentence = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// "UNITEDHEALTH GROUP 401(K) SAVINGS PLAN (0891)" → "UnitedHealth Group 401(k)".
// Only all-caps names are touched; hovering an account shows the bank's own.
const KEEP = /^(IRA|HSA|ETF|US|USA|LLC|SEP|II|III|IV)$/;
function tidy(name) {
  const short = name.replace(/\s*\(\w{3,5}\)$/, "").replace(/(\d\([KB]\)) SAVINGS PLAN$/i, "$1");
  if (short !== short.toUpperCase()) return short;
  return short
    .split(" ")
    .map((w) => (KEEP.test(w) ? w : /^\d/.test(w) ? w.toLowerCase() : w.charAt(0) + w.slice(1).toLowerCase()))
    .join(" ")
    .replace("Unitedhealth", "UnitedHealth");
}

const since = (day) => (day ? ` since ${shortDate(day)}` : "");
const least = (dates) => dates.filter(Boolean).sort()[0] || null;
const sum = (list, get) => list.reduce((s, x) => s + Math.round(get(x) * 100), 0) / 100;

export default function Investments() {
  const { user, token, isAuthInitialized, logout } = useAppStore((s) => s.auth);
  if (!isAuthInitialized) return <div className="bg-page lg-page" />;
  if (!token || !USERS.includes(user?.username)) {
    return <SignIn title="Investments & Savings" allowed={USERS} className="lg-page" signedInAs={token ? user?.username : null} onSwitch={logout} />;
  }
  return <InvestmentsApp token={token} onSignOut={logout} />;
}

function InvestmentsApp({ token, onSignOut }) {
  const request = useRequest(token, onSignOut);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [picked, setPicked] = useState(() => localStorage.getItem(TAB_KEY) || "all");
  useEffect(() => localStorage.setItem(TAB_KEY, picked), [picked]);

  useEffect(() => {
    let cancelled = false;
    request("/investments")
      .then((d) => !cancelled && setData(d))
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [request]);

  const sync = async () => {
    setError(null);
    setSyncing(true);
    try {
      await request("/bank/sync", "POST", {});
      setData(await request("/investments"));
    } catch (e) {
      setError(e.message);
    } finally {
      setSyncing(false);
    }
  };

  // Each tab is the same page with only its accounts. With just one kind there's nothing to pick.
  const every = { accounts: data?.accounts || [], savings: data?.savings || [] };
  const tabbed = every.accounts.length > 0 && every.savings.length > 0;
  const tab = tabbed && TABS.some(([id]) => id === picked) ? picked : every.accounts.length ? (tabbed ? "all" : "investments") : "savings";
  const accounts = tab === "savings" ? [] : every.accounts;
  const savings = tab === "investments" ? [] : every.savings;
  const shownIds = new Set([...accounts, ...savings].map((a) => a.id));
  const history = data && { all: data.history, investments: data.investments_history, savings: data.savings_history }[tab];

  return (
    <div className="bg-page lg-page">
      <div className="bg-wrap">
        {!data && !error && <LoadingBar />}
        <PageTop onSignOut={onSignOut} />

        <div className="lg-head iv-head">
          <div className="lg-when">
            <h1>Investments &amp; Savings</h1>
            {tabbed && (
              <div className="lg-tabs" role="group" aria-label="Accounts">
                {TABS.map(([id, label]) => (
                  <button key={id} aria-pressed={tab === id} onClick={() => setPicked(id)}>
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {data && (
            <div className="lg-status">
              <div>
                {data.synced_at && <span>Synced {ago(data.synced_at)}</span>}
                {data.connected && (
                  <button className="bg-link" disabled={syncing} onClick={sync}>
                    {syncing ? "Syncing…" : "Sync"}
                  </button>
                )}
              </div>
              {data.error && <p className="bg-error">{data.error}</p>}
            </div>
          )}
        </div>

        {error && <p className="bg-error iv-error">{error}</p>}

        {data &&
          (shownIds.size === 0 ? (
            <p className="lg-empty">No investment or savings accounts yet. Ones you link in SimpleFIN show up here after the next sync.</p>
          ) : (
            <>
              <Totals tab={tab} accounts={accounts} savings={savings} history={data.history} />
              {history && <History history={history} saving={tab === "savings"} />}
              <Accounts accounts={accounts} savings={savings} totaled={tab === "savings" && savings.length === 1} />
              <Activity key={tab} activity={data.activity.filter((t) => shownIds.has(t.account_id))} accounts={[...accounts, ...savings]} />
            </>
          ))}
      </div>
    </div>
  );
}

// A few big numbers in a row. Ones without a value are left out.
function Numbers({ items, spread }) {
  return (
    <section className="lg-totals" aria-label="Totals">
      <dl className={spread ? "" : "is-left"}>
        {items.filter(Boolean).map(([label, value, className = ""]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className={className}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const growthItem = (growth, day) =>
  growth === null
    ? ["Growth", "Needs a second day of values", "lg-sub"]
    : [`Growth since ${shortDate(day)}`, signed(growth), growth < 0 ? "is-negative" : ""];

function Totals({ tab, accounts, savings, history }) {
  const invested = sum(accounts, (a) => a.balance);
  const saved = sum(savings, (a) => a.balance || 0);

  if (tab === "investments") {
    const tracked = accounts.filter((a) => a.growth !== null);
    const known = accounts.filter((a) => a.activity_from);
    return (
      <Numbers
        items={[
          ["Total", money.format(invested)],
          known.length > 0 && [`Put in${since(least(known.map((a) => a.activity_from)))}`, money.format(sum(known, (a) => a.contributed))],
          growthItem(tracked.length ? sum(tracked, (a) => a.growth) : null, least(tracked.map((a) => a.since))),
        ]}
      />
    );
  }

  if (tab === "savings") {
    const out = sum(savings, (a) => a.withdrawals);
    return (
      <Numbers
        items={[
          ["Total", money.format(saved)],
          [`Deposits${since(least(savings.map((a) => a.from)))}`, money.format(sum(savings, (a) => a.deposits))],
          ["Interest", money.format(sum(savings, (a) => a.interest))],
          out !== 0 && ["Withdrawals", signed(out)],
        ]}
      />
    );
  }

  // What the chart's two lines are apart by now.
  const now = history.at(-1);
  const growth = history.length > 1 ? sum([now], (d) => d.value - d.put_in) : null;
  return (
    <Numbers
      spread
      items={[
        ["Total", money.format(sum([invested, saved], (n) => n))],
        ["Investments", money.format(invested)],
        ["Savings", money.format(saved)],
        growthItem(growth, history[0]?.day),
      ]}
    />
  );
}

function History({ history, saving }) {
  if (history.length < 2) {
    if (saving) return null;
    return (
      <p className="iv-soon">
        A chart of your total starts here once there are two days to draw. The bank only shares today's value of your
        investments, so each day is saved from now on.
      </p>
    );
  }
  return (
    <section className="iv-section">
      <ValueChart history={history} saving={saving} />
      <details className="iv-table">
        <summary>Show as a table</summary>
        <div>
          <table className="lg-table">
            <thead>
              <tr>
                <th>Day</th>
                <th className="is-num">{saving ? "Balance" : "Value"}</th>
                {!saving && <th className="is-num">Without growth</th>}
              </tr>
            </thead>
            <tbody>
              {[...history].reverse().map((d, n) => (
                <tr key={d.day} className={n % 2 ? "" : "is-band"}>
                  <td>{longDate(d.day)}</td>
                  <td className="is-num">{money.format(d.value)}</td>
                  {!saving && <td className="is-num">{money.format(d.put_in)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

// An account's name and balance on a band, with `children` below.
function Account({ account, children }) {
  return (
    <li>
      <div className="iv-account">
        <span>
          <Tip text={account.name} className="lg-asterisk">
            {tidy(account.name)}
          </Tip>
          <span className="iv-bank">{account.bank}</span>
        </span>
        {account.balance !== null && <span className="bg-amount">{money.format(account.balance)}</span>}
      </div>
      {children}
    </li>
  );
}

// [label, amount] pairs in a row; ones without an amount are left out.
function Facts({ facts }) {
  const known = facts.filter(([, amount]) => amount);
  if (!known.length) return null;
  return (
    <dl className="iv-facts">
      {known.map(([label, amount]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{amount}</dd>
        </div>
      ))}
    </dl>
  );
}

// `totaled`: the numbers at the top already say what went in.
function Accounts({ accounts, savings, totaled }) {
  return (
    <section className="iv-section">
      <h2>Accounts</h2>
      <ul className="iv-accounts">
        {accounts.map((a) => {
          const holdings = a.holdings.filter((h) => h.value !== 0);
          return (
            <Account key={a.id} account={a}>
              {holdings.length > 0 ? (
                <ul>
                  {holdings.map((h, i) => (
                    <li className="iv-holding" key={i}>
                      <span>{tidy(h.name)}</span>
                      <span className="iv-shares">{h.shares !== null && `${h.shares.toLocaleString("en-US", { maximumFractionDigits: 3 })} shares`}</span>
                      <span className="bg-amount">{money.format(h.value)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="iv-holding">{a.balance === 0 ? "Nothing in it yet." : "The bank didn't say what's in it."}</p>
              )}
              <Facts
                facts={[
                  [`Put in${since(a.activity_from)}`, a.contributed ? money.format(a.contributed) : null],
                  [`Growth${since(a.since)}`, a.growth ? signed(a.growth) : null],
                ]}
              />
            </Account>
          );
        })}
        {/* What it started with, plus the rest, is the balance. */}
        {savings.map((a) => (
          <Account key={a.id} account={a}>
            <Facts
              facts={[
                [`Start of ${shortDate(a.from)}`, a.opening !== null ? money.format(a.opening) : null],
                ["Deposits", !totaled && money.format(a.deposits)],
                ["Interest", !totaled && money.format(a.interest)],
                ["Withdrawals", !totaled && a.withdrawals ? signed(a.withdrawals) : null],
              ]}
            />
            <div className="lg-status iv-check">
              <BalanceCheck check={a.check} />
              <BalanceProblem check={a.check} />
            </div>
          </Account>
        ))}
      </ul>
    </section>
  );
}

function Activity({ activity, accounts }) {
  const [all, setAll] = useState(false);
  if (!activity.length) return null;
  const names = new Map(accounts.map((a) => [a.id, tidy(a.name)]));
  const mixed = new Set(activity.map((t) => t.account_id)).size > 1;
  const shown = all ? activity : activity.slice(0, RECENT);

  return (
    <section className="iv-section">
      <h2>Activity</h2>
      <ol className="lg-days">
        {shown.map((t) => (
          <li key={t.id}>
            <div className="iv-activity">
              <span className="lg-date">{shortDate(t.date)}</span>
              <span>
                {t.bank_text ? (
                  <Tip text={t.bank_text} className="lg-asterisk">
                    {sentence(t.text)}
                  </Tip>
                ) : (
                  sentence(t.text)
                )}
                {t.pending && <span className="lg-tag"> pending</span>}
                {mixed && <span className="iv-bank">{names.get(t.account_id)}</span>}
              </span>
              <span className="lg-row-category">{KINDS[t.kind]}</span>
              <span className="bg-amount">{signed(t.amount)}</span>
            </div>
          </li>
        ))}
      </ol>
      {activity.length > RECENT && (
        <button className="bg-link iv-more" onClick={() => setAll((x) => !x)}>
          {all ? "Show fewer" : `Show all ${activity.length}`}
        </button>
      )}
    </section>
  );
}
