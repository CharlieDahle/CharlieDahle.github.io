import { Link, useLocation } from "react-router-dom";

// [path, name, the rest of the name where there's room]
const PAGES = [
  ["/budget", "Budget"],
  ["/budget/ledger", "Ledger"],
  ["/budget/investments", "Investments", " & Savings"],
];

// The line at the top of the ledger and investments pages.
export default function PageTop({ onSignOut }) {
  const { pathname } = useLocation();
  return (
    <header className="lg-top">
      <a href="https://charliedahle.me">charliedahle.me</a>
      <nav aria-label="Budget pages">
        {PAGES.map(([to, name, more]) => (
          <Link key={to} to={to} aria-current={pathname === to ? "page" : undefined}>
            {name}
            {more && <span className="lg-top-more">{more}</span>}
          </Link>
        ))}
      </nav>
      <button onClick={onSignOut}>Sign out</button>
    </header>
  );
}
