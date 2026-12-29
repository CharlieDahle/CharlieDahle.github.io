import Tip from "./Tip";

// A transaction's name. Hovering or focusing it shows exactly what the bank
// calls it. (Phones have no hover; opening the row shows the same text.)
export default function BankName({ item, expanded }) {
  return (
    <Tip text={item.bank_text} className="lg-name-btn" aria-expanded={expanded}>
      {item.name}
    </Tip>
  );
}
