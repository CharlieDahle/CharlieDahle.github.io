import { useState } from "react";
import { NO_FILTERS } from "./ledger";

// The view tabs (children), then search over the month on screen or everything. The extra filters stay tucked
// away until asked for; the button says how many are on.
export default function SearchBar({ scope, onScope, monthLabel, filters, onFilters, categories, children }) {
  const [open, setOpen] = useState(false);
  const set = (key) => (e) => onFilters({ ...filters, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const on = Object.keys(NO_FILTERS).filter((k) => k !== "text" && filters[k] !== NO_FILTERS[k]).length;

  // Dates only make sense across months, so going back to one month drops them.
  const pickScope = (next) => {
    onScope(next);
    if (next === "month") onFilters({ ...filters, from: "", to: "" });
  };

  return (
    <search className="lg-search">
      <div className="lg-search-main">
        {children}
        <input
          className="bg-input"
          type="search"
          placeholder={scope === "all" ? "Search all transactions" : `Search ${monthLabel}`}
          aria-label="Search transactions"
          value={filters.text}
          onChange={set("text")}
        />
        <div className="lg-tabs" role="group" aria-label="Where to search">
          <button aria-pressed={scope === "month"} onClick={() => pickScope("month")}>
            {monthLabel}
          </button>
          <button aria-pressed={scope === "all"} onClick={() => pickScope("all")}>
            All time
          </button>
        </div>
        <button className="bg-link" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          Filters{on > 0 && ` (${on})`}
        </button>
        {(on > 0 || filters.text) && (
          <button className="bg-link" onClick={() => onFilters(NO_FILTERS)}>
            Clear
          </button>
        )}
      </div>

      {open && (
        <div className="lg-filters">
          {scope === "all" && (
            <>
              <label>
                From
                <input className="bg-input" type="date" value={filters.from} max={filters.to || undefined} onChange={set("from")} />
              </label>
              <label>
                To
                <input className="bg-input" type="date" value={filters.to} min={filters.from || undefined} onChange={set("to")} />
              </label>
            </>
          )}
          <label>
            At least
            <input className="bg-input" inputMode="decimal" placeholder="$0.00" value={filters.min} onChange={set("min")} />
          </label>
          <label>
            At most
            <input className="bg-input" inputMode="decimal" placeholder="$0.00" value={filters.max} onChange={set("max")} />
          </label>
          <label>
            Category
            <select className="bg-input" value={filters.category} onChange={set("category")}>
              <option value="">Any</option>
              <option value="none">No category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Type
            <select className="bg-input" value={filters.type} onChange={set("type")}>
              <option value="">Any</option>
              <option value="spent">Spent</option>
              <option value="in">Money in</option>
              <option value="transfer">Transfers</option>
            </select>
          </label>
          <label>
            Source
            <select className="bg-input" value={filters.source} onChange={set("source")}>
              <option value="">Any</option>
              <option value="bank">Chase</option>
              <option value="custom">Custom</option>
            </select>
          </label>
          <label className="lg-tick">
            <input type="checkbox" checked={filters.recurring} onChange={set("recurring")} />
            Recurring only
          </label>
        </div>
      )}
    </search>
  );
}
