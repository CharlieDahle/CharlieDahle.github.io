import { MIN_WIDTH } from "./useColumns";

// The header row: a label per column and a drag handle on each one's right edge.
// Double-click a handle to reset the column; arrow keys nudge it.
export default function ColumnHeads({ columns, style, check = false, onResize }) {
  return (
    <div className="bg-import-row bg-col-heads" style={style}>
      {check && <span />}
      {columns.map(([key, label]) => (
        <span className={`bg-col-head ${key === "amount" ? "is-num" : ""}`} key={key}>
          {label}
          <Handle column={key} label={label} onResize={onResize} />
        </span>
      ))}
    </div>
  );
}

function Handle({ column, label, onResize }) {
  const width = (el) => Math.round(el.parentElement.getBoundingClientRect().width);

  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width(e.currentTarget);
    const move = (ev) => onResize(column, Math.max(MIN_WIDTH, Math.round(startWidth + ev.clientX - startX)));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.classList.remove("bg-col-resizing");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    document.body.classList.add("bg-col-resizing");
  };

  const onKeyDown = (e) => {
    const step = e.key === "ArrowRight" ? 10 : e.key === "ArrowLeft" ? -10 : 0;
    if (!step) return;
    e.preventDefault();
    onResize(column, Math.max(MIN_WIDTH, width(e.currentTarget) + step));
  };

  return (
    <span
      className="bg-col-handle"
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${label} column`}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={() => onResize(column, null)}
    />
  );
}
