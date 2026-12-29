import { useState } from "react";
import { TOUCH, useMedia } from "../Budget/useMedia";
import { longDate, parseMoney } from "./ledger";

// `none` is what the blank choice is called; null leaves it out.
function CategorySelect({ value, onChange, categories, none = "No category" }) {
  return (
    <select className="bg-input" value={value ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      {none && <option value="">{none}</option>}
      {categories.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

const onEscape = (cancel) => (e) => e.key === "Escape" && cancel();

// A bank transaction. The amount, date and bank text are facts and can't be
// changed; what's here is how it's shown and sorted.
export function TransactionEditor({ item, count, categories, onSave, onCancel }) {
  const start = { name: item.name, category_id: item.category_id, recurring: item.recurring, transfer: item.transfer };
  const [form, setForm] = useState(start);
  // A pending charge is replaced when it posts, so a choice for it alone would be lost.
  const canSplit = count > 1 && !item.pending;
  const [onlyThis, setOnlyThis] = useState(item.only_this.length > 0);
  const [busy, setBusy] = useState(false);

  // Only what you touched is sent, so the rest stays automatic. A blank name goes back to the automatic one.
  const changes = Object.fromEntries(
    Object.keys(form)
      .filter((k) => form[k] !== start[k])
      .map((k) => [k, k === "name" ? (form.name.trim() === item.auto_name ? null : form.name.trim() || null) : form[k]]),
  );
  const changed = Object.keys(changes).length > 0;

  const submit = async (e) => {
    e.preventDefault();
    if (!changed || busy) return;
    setBusy(true);
    await onSave({ ...changes, only_this: canSplit && onlyThis });
    setBusy(false);
  };

  return (
    <form className="lg-editor" onSubmit={submit} onKeyDown={onEscape(onCancel)}>
      <dl className="lg-facts">
        <div>
          <dt>Bank text</dt>
          <dd>{item.bank_text}</dd>
        </div>
        <div>
          <dt>{item.pending ? "Pending since" : "Posted"}</dt>
          <dd>{longDate(item.date)}</dd>
        </div>
        {item.purchased && item.purchased !== item.date && (
          <div>
            <dt>Purchased</dt>
            <dd>{longDate(item.purchased)}</dd>
          </div>
        )}
      </dl>
      <div className="lg-fields">
        <label>
          Name
          <input
            className="bg-input"
            value={form.name}
            maxLength={100}
            placeholder={item.auto_name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </label>
        <label>
          Category{item.guessed && form.category_id === item.category_id ? " (sorted automatically)" : ""}
          {/* Clearing a category you picked hands it back to automatic sorting. */}
          <CategorySelect
            value={form.category_id}
            categories={categories}
            none={item.category_id === null ? "No category" : item.guessed ? null : "Automatic"}
            onChange={(category_id) => setForm({ ...form, category_id })}
          />
        </label>
      </div>
      <div className="lg-actions">
        <label className="lg-tick">
          <input type="checkbox" checked={form.recurring} onChange={(e) => setForm({ ...form, recurring: e.target.checked })} />
          Recurring
        </label>
        <label className="lg-tick">
          <input type="checkbox" checked={form.transfer} onChange={(e) => setForm({ ...form, transfer: e.target.checked })} />
          Transfer between my accounts
        </label>
      </div>
      <div className="lg-actions">
        <button className="bg-btn" disabled={!changed || busy}>
          Save
        </button>
        <button type="button" className="bg-link" onClick={onCancel}>
          Cancel
        </button>
        {canSplit && (
          <label className="lg-tick">
            <input type="checkbox" checked={onlyThis} onChange={(e) => setOnlyThis(e.target.checked)} />
            Just this one, not all {count} from {item.auto_name}
          </label>
        )}
      </div>
    </form>
  );
}

// An expense that never touches the bank, like cash. Fully yours to change or delete.
export function CustomEditor({ initial, categories, onSave, onDelete, onCancel }) {
  const [form, setForm] = useState({
    name: initial.name,
    amount: initial.amount === "" ? "" : String(Math.abs(initial.amount)),
    date: initial.date,
    category_id: initial.category_id,
    recurring: initial.recurring,
  });
  const [busy, setBusy] = useState(false);
  const touch = useMedia(TOUCH);
  const amount = parseMoney(form.amount);
  const valid = form.name.trim() && amount > 0 && form.date;
  const run = async (fn) => {
    setBusy(true);
    await fn();
    setBusy(false);
  };

  return (
    <form
      className="lg-editor"
      onKeyDown={onEscape(onCancel)}
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !busy) run(() => onSave({ ...form, name: form.name.trim(), amount }));
      }}
    >
      <div className="lg-fields">
        <label>
          Name
          <input
            className="bg-input"
            autoFocus={!(touch && onDelete)} // opening one to look shouldn't bring up the keyboard
            maxLength={100}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </label>
        <label>
          Amount
          <input
            className="bg-input"
            inputMode="decimal"
            placeholder="$0.00"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
          />
        </label>
        <label>
          Date
          <input className="bg-input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        </label>
        <label>
          Category
          <CategorySelect value={form.category_id} categories={categories} onChange={(category_id) => setForm({ ...form, category_id })} />
        </label>
        <label className="lg-tick">
          <input type="checkbox" checked={form.recurring} onChange={(e) => setForm({ ...form, recurring: e.target.checked })} />
          Recurring
        </label>
      </div>
      <div className="lg-actions">
        <button className="bg-btn" disabled={!valid || busy}>
          {onDelete ? "Save" : "Add"}
        </button>
        <button type="button" className="bg-link" onClick={onCancel}>
          Cancel
        </button>
        {onDelete && (
          <button type="button" className="bg-link is-danger" disabled={busy} onClick={() => run(onDelete)}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
