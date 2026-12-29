import { money, shortDate } from "./ledger";

const CHECKS = {
  ok: () => "Matches Chase",
  off: (check) => `Off from Chase by ${money.format(Math.abs(check.off_by))}`,
  started: () => "Balance check starts with the next sync",
  waiting: () => "Not checked against Chase yet",
};

// Whether an account's transactions add up to what the bank says it holds.
export function BalanceCheck({ check }) {
  return <span className={`lg-check is-${check.state}`}>{CHECKS[check.state](check)}</span>;
}

// What to make of it when they don't.
export function BalanceProblem({ check }) {
  if (check.state !== "off") return null;
  return (
    <p>
      Since {shortDate(new Date(check.since).toLocaleDateString("en-CA"))}, the balance moved by{" "}
      {money.format(Math.abs(check.off_by))} {check.off_by > 0 ? "more" : "less"} than these transactions add up to. A late posting
      can cause this for a day or so; if it stays, one is missing or doubled.
    </p>
  );
}
