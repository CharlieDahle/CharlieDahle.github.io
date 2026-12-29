import { useEffect, useState } from "react";

// Column widths for the import review tables, shared by every section so the
// same column lines up everywhere, and kept between visits.
export const MIN_WIDTH = 50;
const KEY = "budget.importColumns";
const DEFAULTS = { date: 70, name: 160, category: 200, amount: 110, recurring: 180, resolve: 240 };
const CHECK = 20; // the include checkbox
const GAP = 12; // matches .bg-import-row's gap

export function useColumns() {
  const [widths, setWidths] = useState(() => {
    try {
      return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
    } catch {
      return DEFAULTS;
    }
  });
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(widths));
  }, [widths]);

  // null puts a column back to its default width.
  const resize = (key, width) => setWidths((w) => ({ ...w, [key]: width ?? DEFAULTS[key] }));

  // Grid sizes for a row with these columns, as variables so phones can lay rows out their own way. The name column fills what's left
  // but never gets narrower than its set width; past the window's width the table scrolls.
  const layout = (keys, { check = false } = {}) => {
    const tracks = keys.map((k) => (k === "name" ? `minmax(${widths.name}px, 1fr)` : `${widths[k]}px`));
    if (check) tracks.unshift(`${CHECK}px`);
    const min = keys.reduce((sum, k) => sum + widths[k], check ? CHECK : 0) + GAP * (tracks.length - 1);
    return { "--columns": tracks.join(" "), "--min-width": `${min}px` };
  };

  return { resize, layout };
}
