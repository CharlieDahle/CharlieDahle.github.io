import { useTip } from "./useTip";

// A button that shows `text` in a small box while it's hovered, focused or tapped.
export default function Tip({ text, children, ...rest }) {
  const { show, hide, hover, tip } = useTip(text);
  return (
    <>
      <button type="button" {...hover} onClick={show} onFocus={show} onBlur={hide} {...rest}>
        {children}
      </button>
      {tip}
    </>
  );
}
