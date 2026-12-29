import { useRef, useState } from "react";
import { colorOf } from "./palette";
import { money, shortDate } from "../Ledger/ledger";

// A second tap this soon was meant for the charge that just left.
const DOUBLE_TAP = 350;

// SortStack for phones: one charge at a time, and a button per category to tap.
// No hover here either, so the bank's own words are on the card.
export default function SortTaps({ groups, position, categories, onSort, onUndo, onDone, onCreate, doneText }) {
  const group = groups[position];
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState(null); // what the last tap did
  const sentAt = useRef(0);

  const send = (category) => {
    if (!group || Date.now() - sentAt.current < DOUBLE_TAP) return;
    sentAt.current = Date.now();
    setLast(category ? `${group.name} is in ${category.name}` : `Skipped ${group.name}`);
    onSort(group, category?.id ?? null);
  };

  const undo = () => {
    setLast(null);
    onUndo();
  };

  const create = async (e) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    const category = await onCreate(name.trim());
    setBusy(false);
    if (!category) return;
    setNaming(false);
    setName("");
    send(category);
  };

  const texts = group?.bankTexts || [];

  return (
    <div className="bg-taps">
      {group ? (
        <div className="bg-taps-card">
          <span className="bg-taps-name">{group.name}</span>
          <span className="bg-taps-amount">{money.format(group.total)}</span>
          <span className="bg-quiet">
            {group.count > 1 && `${group.count} charges, `}
            {shortDate(group.first)}
            {group.first !== group.last && ` to ${shortDate(group.last)}`}
          </span>
          {texts.length > 0 && (
            <span className="bg-taps-bank">
              {texts[0]}
              {texts.length > 1 && ` and ${texts.length - 1} more`}
            </span>
          )}
        </div>
      ) : (
        <p className="bg-quiet bg-taps-card">All sorted.</p>
      )}

      {naming ? (
        <form className="bg-taps-new" onSubmit={create}>
          <input
            className="bg-input"
            autoFocus
            maxLength={40}
            placeholder="Category name"
            aria-label="New category name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button className="bg-btn" disabled={!name.trim() || busy}>
            Add
          </button>
          <button type="button" className="bg-link" onClick={() => setNaming(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <div className="bg-taps-grid" role="group" aria-label="Categories">
          {categories.map((c) => (
            <button type="button" key={c.id} disabled={!group} onClick={() => send(c)}>
              <span className="bg-dot" style={{ background: colorOf(c) }} />
              <span>{c.name}</span>
            </button>
          ))}
          <button type="button" className="is-new" disabled={!group} onClick={() => setNaming(true)}>
            New category
          </button>
        </div>
      )}

      <div className="bg-taps-foot">
        <span className="bg-quiet bg-taps-last" role="status">
          {last || `${Math.min(position + 1, groups.length)} of ${groups.length}`}
        </span>
        <div>
          <button type="button" className="bg-link" onClick={() => send(null)} disabled={!group}>
            Skip
          </button>
          <button type="button" className="bg-link" onClick={undo} disabled={position === 0}>
            Undo
          </button>
          <span className="bg-spacer" />
          <button type="button" className="bg-link" onClick={onDone}>
            {group ? "Skip the rest" : doneText}
          </button>
        </div>
      </div>
    </div>
  );
}
