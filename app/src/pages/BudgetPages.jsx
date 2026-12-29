import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import Budget from "./Budget/Budget.jsx";
import Investments from "./Investments/Investments.jsx";
import Ledger from "./Ledger/Ledger.jsx"; // the extension matters: ledger.js is next to it
import "./phone.css"; // last, so it wins over the pages' own styles

// The budget, ledger and investments pages. They load as one piece, so going
// between them never waits for code or shows an empty page.
export default function BudgetPages() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <Routes>
      <Route index element={<Budget />} />
      <Route path="ledger" element={<Ledger />} />
      <Route path="investments" element={<Investments />} />
      <Route path="*" element={<Navigate to="/budget" replace />} />
    </Routes>
  );
}
