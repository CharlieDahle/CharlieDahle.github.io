import { ChevronLeft, ChevronRight } from "lucide-react";
import { currentMonth, shiftMonth } from "./ledger";

// The arrows next to a month's name. `future` allows months that haven't started.
export default function MonthSteps({ month, onMonth, future = false }) {
  return (
    <span className="lg-steps">
      <button aria-label="Previous month" onClick={() => onMonth(shiftMonth(month, -1))}>
        <ChevronLeft size={20} />
      </button>
      <button aria-label="Next month" disabled={!future && month >= currentMonth()} onClick={() => onMonth(shiftMonth(month, 1))}>
        <ChevronRight size={20} />
      </button>
      {month !== currentMonth() && (
        <button className="bg-link" onClick={() => onMonth(currentMonth())}>
          This month
        </button>
      )}
    </span>
  );
}
