import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

// A transaction's name. Hovering or focusing it shows exactly what the bank
// calls it. (Phones have no hover; opening the row shows the same text.)
export default function BankName({ item, expanded }) {
  const ref = useRef(null);
  const [at, setAt] = useState(null);
  const id = useId();

  const show = () => {
    const r = ref.current.getBoundingClientRect();
    setAt({ left: Math.min(r.left, window.innerWidth - 340), top: r.bottom + 6 });
  };
  const hide = () => setAt(null);

  useEffect(() => {
    if (!at) return;
    window.addEventListener("scroll", hide, true);
    return () => window.removeEventListener("scroll", hide, true);
  }, [at]);

  return (
    <>
      <button
        type="button"
        ref={ref}
        className="lg-name-btn"
        aria-expanded={expanded}
        aria-describedby={at && item.bank_text ? id : undefined}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
      >
        {item.name}
      </button>
      {at &&
        item.bank_text &&
        createPortal(
          <div className="lg-tip" role="tooltip" id={id} style={at}>
            {item.bank_text}
          </div>,
          document.body,
        )}
    </>
  );
}
