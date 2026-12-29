import { Link, useLocation } from "react-router-dom";

const PAGES = [
  ["/budget", "Budget"],
  ["/budget/ledger", "Ledger"],
  ["/budget/investments", "Investments & Savings"],
];

// The line at the top of the ledger and investments pages.
export default function PageTop({ onSignOut }) {
  const { pathname } = useLocation();
  return (
    <header className="lg-top">
      <a href="https://charliedahle.me">charliedahle.me</a>
      <nav aria-label="Budget pages">
        {PAGES.map(([to, name]) => (
          <Link key={to} to={to} aria-current={pathname === to ? "page" : undefined}>
            {name}
          </Link>
        ))}
      </nav>
      <button onClick={onSignOut}>Sign out</button>
    </header>
  );
}
