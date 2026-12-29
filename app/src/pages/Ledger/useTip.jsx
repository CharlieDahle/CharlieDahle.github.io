import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";

// A small box of text next to something while it's hovered. Spread `hover` on
// the element and render `tip` anywhere.
export function useTip(text) {
  const [at, setAt] = useState(null);
  const id = useId();
  const open = at && text;

  const show = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, window.innerWidth - 340));
    setAt({ left, top: r.bottom + 6 });
  };
  const hide = () => setAt(null);

  useEffect(() => {
    if (!at) return;
    window.addEventListener("scroll", hide, true);
    window.addEventListener("pointerdown", hide, true); // a finger never "leaves"
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("pointerdown", hide, true);
    };
  }, [at]);

  return {
    show,
    hide,
    hover: { onMouseEnter: show, onMouseLeave: hide, "aria-describedby": open ? id : undefined },
    tip:
      open &&
      createPortal(
        <div className="lg-tip" role="tooltip" id={id} style={at}>
          {text}
        </div>,
        document.body,
      ),
  };
}
