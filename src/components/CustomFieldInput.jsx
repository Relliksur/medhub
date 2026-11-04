import React, { useState } from "react";
import { Star, Heart, ThumbsUp } from "lucide-react";
import { cn } from "@/lib/utils";

const inputClass = "w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none";

function RadioInput({ field, value, onChange }) {
  const options = field.options || [];
  const initiallyOther = field.allow_other && value && !options.includes(value);
  const [isOtherMode, setIsOtherMode] = useState(initiallyOther);
  const [otherText, setOtherText] = useState(initiallyOther ? value : "");

  return (
    <div className="mt-1 space-y-1.5">
      {options.map(opt => (
        <label key={opt} className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="radio" name={field.name} checked={!isOtherMode && value === opt} onChange={() => { setIsOtherMode(false); onChange(opt); }} />
          {opt}
        </label>
      ))}
      {field.allow_other && (
        <div className="space-y-1">
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="radio" name={field.name} checked={isOtherMode} onChange={() => { setIsOtherMode(true); onChange(otherText); }} />
            Outro:
          </label>
          {isOtherMode && (
            <input type="text" value={otherText} onChange={e => { setOtherText(e.target.value); onChange(e.target.value); }} placeholder="Especifique..." className={inputClass} />
          )}
        </div>
      )}
    </div>
  );
}

function CheckboxInput({ field, value, onChange }) {
  const selected = Array.isArray(value) ? value : [];
  const options = field.options || [];
  const otherValue = field.allow_other ? selected.find(s => !options.includes(s)) : null;
  const [otherInput, setOtherInput] = useState(otherValue || "");

  const toggle = (opt) => {
    if (selected.includes(opt)) onChange(selected.filter(s => s !== opt));
    else onChange([...selected, opt]);
  };

  const toggleOther = () => {
    if (otherValue !== null && otherValue !== undefined) {
      onChange(selected.filter(s => options.includes(s)));
      setOtherInput("");
    } else {
      onChange([...selected, otherInput]);
    }
  };

  return (
    <div className="mt-1 space-y-1.5">
      {options.map(opt => (
        <label key={opt} className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={selected.includes(opt)} onChange={() => toggle(opt)} />
          {opt}
        </label>
      ))}
      {field.allow_other && (
        <div className="space-y-1">
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={otherValue !== null && otherValue !== undefined} onChange={toggleOther} />
            Outro:
          </label>
          {otherValue !== null && otherValue !== undefined && (
            <input type="text" value={otherInput} onChange={e => { setOtherInput(e.target.value); onChange([...selected.filter(s => options.includes(s)), e.target.value]); }} placeholder="Especifique..." className={inputClass} />
          )}
        </div>
      )}
    </div>
  );
}

function LinearScaleInput({ field, value, onChange }) {
  const min = field.min_value ?? 0;
  const max = field.max_value ?? 10;
  const scale = [];
  for (let i = min; i <= max; i++) scale.push(i);

  return (
    <div className="mt-1">
      <div className="flex items-center gap-1.5 flex-wrap">
        {scale.map(num => (
          <button key={num} type="button" onClick={() => onChange(num)} className={cn("w-9 h-9 rounded-lg text-sm font-medium border transition-colors", value === num ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-muted")}>
            {num}
          </button>
        ))}
      </div>
      <div className="flex justify-between mt-2 text-xs text-muted-foreground">
        <span>{field.min_label || ""}</span>
        <span>{field.max_label || ""}</span>
      </div>
    </div>
  );
}

function RatingInput({ field, value, onChange }) {
  const levels = field.num_levels || 5;
  const iconType = field.icon || "star";
  const icons = { star: Star, heart: Heart, like: ThumbsUp };
  const IconComp = icons[iconType] || Star;

  return (
    <div className="mt-1 flex gap-1">
      {Array.from({ length: levels }, (_, i) => i + 1).map(level => (
        <button key={level} type="button" onClick={() => onChange(level)} className={cn("p-1 transition-colors", (value || 0) >= level ? "text-amber-500" : "text-muted-foreground/30 hover:text-muted-foreground")}>
          {iconType === "number" ? <span className="text-lg font-bold w-6 inline-block text-center">{level}</span> : <IconComp className="w-6 h-6" fill={(value || 0) >= level ? "currentColor" : "none"} />}
        </button>
      ))}
    </div>
  );
}

function RadioGridInput({ field, value, onChange }) {
  const rows = field.rows || [];
  const columns = field.columns || [];
  const grid = value || {};

  return (
    <div className="mt-1 overflow-x-auto">
      <table className="text-sm">
        <thead>
          <tr>
            <th></th>
            {columns.map(col => <th key={col} className="px-3 py-2 text-xs font-medium text-muted-foreground whitespace-nowrap text-left">{col}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rIdx) => (
            <tr key={rIdx}>
              <td className="px-3 py-2 text-xs font-medium whitespace-nowrap">{row}</td>
              {columns.map((col, cIdx) => (
                <td key={cIdx} className="px-3 py-2 text-center">
                  <input type="radio" name={`${field.name}_r${rIdx}`} checked={grid[row] === col} onChange={() => onChange({ ...grid, [row]: col })} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CheckboxGridInput({ field, value, onChange }) {
  const rows = field.rows || [];
  const columns = field.columns || [];
  const grid = value || {};

  const toggleCell = (row, col) => {
    const current = grid[row] || [];
    const next = current.includes(col) ? current.filter(c => c !== col) : [...current, col];
    onChange({ ...grid, [row]: next });
  };

  return (
    <div className="mt-1 overflow-x-auto">
      <table className="text-sm">
        <thead>
          <tr>
            <th></th>
            {columns.map(col => <th key={col} className="px-3 py-2 text-xs font-medium text-muted-foreground whitespace-nowrap text-left">{col}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rIdx) => (
            <tr key={rIdx}>
              <td className="px-3 py-2 text-xs font-medium whitespace-nowrap">{row}</td>
              {columns.map((col, cIdx) => (
                <td key={cIdx} className="px-3 py-2 text-center">
                  <input type="checkbox" checked={(grid[row] || []).includes(col)} onChange={() => toggleCell(row, col)} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function CustomFieldInput({ field, value, onChange }) {
  switch (field.type) {
    case "text":
      return <input type="text" value={value || ""} onChange={e => onChange(e.target.value)} className={inputClass} />;
    case "number":
      return <input type="number" value={value || ""} onChange={e => onChange(e.target.value)} className={inputClass} />;
    case "date":
      return <input type="date" value={value || ""} onChange={e => onChange(e.target.value)} className={inputClass} />;
    case "dropdown":
      return (
        <select value={value || ""} onChange={e => onChange(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
          <option value="">Selecione...</option>
          {(field.options || []).map(opt => <option key={opt} value={opt}>{opt}</option>)}
        </select>
      );
    case "radio":
      return <RadioInput field={field} value={value} onChange={onChange} />;
    case "checkbox":
      return <CheckboxInput field={field} value={value} onChange={onChange} />;
    case "linear_scale":
      return <LinearScaleInput field={field} value={value} onChange={onChange} />;
    case "rating":
      return <RatingInput field={field} value={value} onChange={onChange} />;
    case "radio_grid":
      return <RadioGridInput field={field} value={value} onChange={onChange} />;
    case "checkbox_grid":
      return <CheckboxGridInput field={field} value={value} onChange={onChange} />;
    default:
      return <input type="text" value={value || ""} onChange={e => onChange(e.target.value)} className={inputClass} />;
  }
}