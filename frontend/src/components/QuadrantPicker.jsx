import { QUADRANTS } from "../quadrants.js";

const HINTS = { do: "urgent, important", schedule: "important", delegate: "urgent", eliminate: "neither" };

// Chooses the box a task goes in, as an alternative to dragging.
export default function QuadrantPicker({ value, onChange }) {
  return (
    <select className="timing-select" aria-label="Box" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="inbox">Inbox (decide later)</option>
      {QUADRANTS.map((q) => (
        <option key={q.key} value={q.key}>
          {q.label} ({HINTS[q.key]})
        </option>
      ))}
    </select>
  );
}
