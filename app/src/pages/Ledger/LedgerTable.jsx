import { Fragment, useMemo, useState } from "react";
import { shortDate, signed } from "./ledger";

const TYPES = { spent: "Spent", in: "In", transfer: "Transfer" };

// [key, header, what to sort by]
const COLUMNS = [
  ["date", "Date", (i) => i.date],
  ["name", "Name", (i) => i.name.toLowerCase()],
  ["bank_text", "Bank text", (i) => i.bank_text.toLowerCase()],
  ["category", "Category", (i) => i.category.toLowerCase()],
  ["type", "Type", (i) => TYPES[i.type]],
  ["recurring", "Recurring", (i) => (i.recurring ? 0 : 1)],
  ["amount", "Amount", (i) => i.amount],
];

// Every row as it is, with the bank's own text. Click a header to sort by it,
// again to flip it.
export default function LedgerTable({ items, editing, onPick, editorFor }) {
  const [sort, setSort] = useState({ key: "date", down: true });

  const sorted = useMemo(() => {
    const value = COLUMNS.find(([key]) => key === sort.key)[2];
    return [...items].sort((a, b) => {
      const [x, y] = [value(a), value(b)];
      // Blanks go last either way.
      if (x === "" || y === "") return (x === "") - (y === "");
      const order = typeof x === "number" ? x - y : x.localeCompare(y);
      return (sort.down ? -order : order) || b.date.localeCompare(a.date);
    });
  }, [items, sort]);

  return (
    <div className="lg-table-wrap">
      <table className="lg-table">
        <thead>
          <tr>
            {COLUMNS.map(([key, label]) => (
              <th
                key={key}
                className={key === "amount" ? "is-num" : ""}
                aria-sort={sort.key === key ? (sort.down ? "descending" : "ascending") : "none"}
              >
                <button onClick={() => setSort((s) => ({ key, down: s.key === key ? !s.down : key === "date" }))}>
                  {label}
                  <span aria-hidden="true">{sort.key === key ? (sort.down ? " ↓" : " ↑") : ""}</span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((i, n) => (
            <Fragment key={i.key}>
              <tr className={n % 2 ? "" : "is-band"} onClick={() => onPick(i)}>
                <td className="lg-nowrap">{shortDate(i.date)}</td>
                <td>
                  <button className="lg-name-btn" aria-expanded={editing === i.key}>
                    {i.name}
                  </button>
                  {i.pending && <span className="lg-tag"> pending</span>}
                </td>
                <td className="lg-bank-text">{i.bank_text || <span className="lg-tag">custom</span>}</td>
                <td>{i.category}</td>
                <td>{TYPES[i.type]}</td>
                <td>{i.recurring ? "Yes" : ""}</td>
                <td className="is-num">{signed(i.amount)}</td>
              </tr>
              {editing === i.key && (
                <tr className="lg-edit-row">
                  <td colSpan={COLUMNS.length}>{editorFor(i)}</td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
