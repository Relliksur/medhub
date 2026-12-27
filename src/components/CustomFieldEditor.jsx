import React, { useState } from "react";
import { Plus, Trash2, ChevronUp, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";

const fieldTypes = [
  { value: "text", label: "Texto" },
  { value: "number", label: "Número" },
  { value: "date", label: "Data" },
  { value: "dropdown", label: "Lista suspensa (select)" },
  { value: "radio", label: "Múltipla escolha (rádio)" },
  { value: "checkbox", label: "Caixas de seleção (checkbox)" },
  { value: "linear_scale", label: "Escala linear" },
  { value: "rating", label: "Classificação (estrelas)" },
  { value: "radio_grid", label: "Grade de múltipla escolha" },
  { value: "checkbox_grid", label: "Grade de caixas de seleção" },
];

const ratingIcons = [
  { value: "star", label: "Estrela" },
  { value: "heart", label: "Coração" },
  { value: "like", label: "Like" },
  { value: "number", label: "Número" },
];

function OptionsListEditor({ options, onChange, showOther, allowOther, onToggleOther, placeholder = "Opção" }) {
  const updateOption = (i, val) => {
    const next = [...options];
    next[i] = val;
    onChange(next);
  };
  const addOption = () => onChange([...options, ""]);
  const removeOption = (i) => onChange(options.filter((_, idx) => idx !== i));
  const moveOption = (i, dir) => {
    const target = i + dir;
    if (target < 0 || target >= options.length) return;
    const next = [...options];
    [next[i], next[target]] = [next[target], next[i]];
    onChange(next);
  };

  return (
    <div className="space-y-2">
      {options.map((opt, i) => (
        <div key={i} className="flex items-center gap-1">
          <input
            type="text"
            value={opt}
            onChange={e => updateOption(i, e.target.value)}
            placeholder={`${placeholder} ${i + 1}`}
            className="flex-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none"
          />
          <button onClick={() => moveOption(i, -1)} disabled={i === 0} className="p-1.5 rounded-lg hover:bg-muted disabled:opacity-30 transition-colors">
            <ChevronUp className="w-4 h-4" />
          </button>
          <button onClick={() => moveOption(i, 1)} disabled={i === options.length - 1} className="p-1.5 rounded-lg hover:bg-muted disabled:opacity-30 transition-colors">
            <ChevronDown className="w-4 h-4" />
          </button>
          <button onClick={() => removeOption(i)} className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ))}
      <button onClick={addOption} className="flex items-center gap-1 text-sm text-primary hover:underline">
        <Plus className="w-4 h-4" /> Adicionar opção
      </button>
      {showOther && (
        <label className="flex items-center gap-2 text-sm cursor-pointer pt-1">
          <input type="checkbox" checked={allowOther} onChange={e => onToggleOther(e.target.checked)} />
          Permitir opção "Outro" (texto livre)
        </label>
      )}
    </div>
  );
}

export default function CustomFieldEditor({ onSave, editingField, onCancelEdit }) {
  const [label, setLabel] = useState(editingField?.label || "");
  const [type, setType] = useState(editingField?.type || "text");
  const [options, setOptions] = useState(editingField?.options?.length ? editingField.options : [""]);
  const [allowOther, setAllowOther] = useState(editingField?.allow_other || false);
  const [minValue, setMinValue] = useState(editingField?.min_value ?? 0);
  const [maxValue, setMaxValue] = useState(editingField?.max_value ?? 10);
  const [minLabel, setMinLabel] = useState(editingField?.min_label || "");
  const [maxLabel, setMaxLabel] = useState(editingField?.max_label || "");
  const [numLevels, setNumLevels] = useState(editingField?.num_levels || 5);
  const [icon, setIcon] = useState(editingField?.icon || "star");
  const [rows, setRows] = useState(editingField?.rows?.length ? editingField.rows : [""]);
  const [columns, setColumns] = useState(editingField?.columns?.length ? editingField.columns : [""]);
  const [minSelections, setMinSelections] = useState(editingField?.min_selections || 0);
  const [maxSelections, setMaxSelections] = useState(editingField?.max_selections || 0);
  const [requireOnePerRow, setRequireOnePerRow] = useState(editingField?.require_one_per_row || false);
  const [noRepeatColumn, setNoRepeatColumn] = useState(editingField?.no_repeat_column || false);
  const [error, setError] = useState("");

  const handleSave = () => {
    if (!label.trim()) return;
    const cleanOptions = options.filter(o => o.trim());
    if ((type === "dropdown" || type === "radio" || type === "checkbox") && cleanOptions.length === 0) {
      setError("Adicione pelo menos uma opção para este tipo de campo.");
      return;
    }
    if ((type === "dropdown" || type === "radio" || type === "checkbox") && cleanOptions.length !== new Set(cleanOptions).size) {
      setError("Existem opções duplicadas. Use valores únicos para cada opção.");
      return;
    }
    const cleanRows = rows.filter(r => r.trim());
    const cleanColumns = columns.filter(c => c.trim());
    if ((type === "radio_grid" || type === "checkbox_grid") && (cleanRows.length === 0 || cleanColumns.length === 0)) {
      setError("Adicione pelo menos uma linha e uma coluna.");
      return;
    }
    if ((type === "radio_grid" || type === "checkbox_grid") && cleanRows.length !== new Set(cleanRows).size) {
      setError("Existem linhas duplicadas. Use nomes únicos para cada linha.");
      return;
    }
    if ((type === "radio_grid" || type === "checkbox_grid") && cleanColumns.length !== new Set(cleanColumns).size) {
      setError("Existem colunas duplicadas. Use nomes únicos para cada coluna.");
      return;
    }
    setError("");
    const name = editingField?.name || label.toLowerCase().replace(/\s+/g, "_");
    const field = { ...(editingField?.id ? { id: editingField.id } : {}), name, label, type };

    if (type === "dropdown" || type === "radio" || type === "checkbox") {
      field.options = options.filter(o => o.trim());
    }
    if (type === "radio" || type === "checkbox") {
      field.allow_other = allowOther;
    }
    if (type === "checkbox") {
      field.min_selections = minSelections;
      field.max_selections = maxSelections;
    }
    if (type === "linear_scale") {
      field.min_value = minValue;
      field.max_value = maxValue;
      field.min_label = minLabel;
      field.max_label = maxLabel;
    }
    if (type === "rating") {
      field.num_levels = numLevels;
      field.icon = icon;
    }
    if (type === "radio_grid" || type === "checkbox_grid") {
      field.rows = rows.filter(r => r.trim());
      field.columns = columns.filter(c => c.trim());
      if (type === "radio_grid") {
        field.require_one_per_row = requireOnePerRow;
        field.no_repeat_column = noRepeatColumn;
      }
    }
    onSave(field);
    if (onCancelEdit) { onCancelEdit(); }
    else { setLabel(""); setType("text"); setOptions([""]); setAllowOther(false); setRows([""]); setColumns([""]); }
  };

  const needsOptions = type === "dropdown" || type === "radio" || type === "checkbox";
  const showOther = type === "radio" || type === "checkbox";
  const isGrid = type === "radio_grid" || type === "checkbox_grid";

  return (
    <div className="space-y-4 p-4 rounded-lg border border-border bg-muted/30">
      <div className="flex gap-2">
        <input
          type="text"
          value={label}
          onChange={e => setLabel(e.target.value)}
          placeholder="Nome do campo"
          className="flex-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none"
        />
        <select
          value={type}
          onChange={e => { setType(e.target.value); setError(""); }}
          className="px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none"
        >
          {fieldTypes.map(ft => <option key={ft.value} value={ft.value}>{ft.label}</option>)}
        </select>
      </div>

      {needsOptions && (
        <div>
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 block">Opções</label>
          <OptionsListEditor options={options} onChange={setOptions} showOther={showOther} allowOther={allowOther} onToggleOther={setAllowOther} />
        </div>
      )}

      {type === "checkbox" && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Mín. seleções (0 = livre)</label>
            <input type="number" min="0" value={minSelections} onChange={e => setMinSelections(Number(e.target.value))} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Máx. seleções (0 = livre)</label>
            <input type="number" min="0" value={maxSelections} onChange={e => setMaxSelections(Number(e.target.value))} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
          </div>
        </div>
      )}

      {type === "linear_scale" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Valor mínimo</label>
              <input type="number" value={minValue} onChange={e => setMinValue(Number(e.target.value))} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Valor máximo</label>
              <input type="number" value={maxValue} onChange={e => setMaxValue(Number(e.target.value))} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Rótulo do valor mínimo</label>
            <input type="text" value={minLabel} onChange={e => setMinLabel(e.target.value)} placeholder="Ex: Discordo totalmente" className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Rótulo do valor máximo</label>
            <input type="text" value={maxLabel} onChange={e => setMaxLabel(e.target.value)} placeholder="Ex: Concordo totalmente" className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
          </div>
        </div>
      )}

      {type === "rating" && (
        <div className="space-y-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Número de níveis (3–10)</label>
            <input type="number" min="3" max="10" value={numLevels} onChange={e => setNumLevels(Math.min(10, Math.max(3, Number(e.target.value))))} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Ícone</label>
            <select value={icon} onChange={e => setIcon(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
              {ratingIcons.map(ri => <option key={ri.value} value={ri.value}>{ri.label}</option>)}
            </select>
          </div>
        </div>
      )}

      {isGrid && (
        <div className="space-y-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 block">Linhas (sub-perguntas)</label>
            <OptionsListEditor options={rows} onChange={setRows} showOther={false} placeholder="Linha" />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 block">Colunas (opções de resposta)</label>
            <OptionsListEditor options={columns} onChange={setColumns} showOther={false} placeholder="Coluna" />
          </div>
          {type === "radio_grid" && (
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={requireOnePerRow} onChange={e => setRequireOnePerRow(e.target.checked)} />
                Exigir uma resposta por linha
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={noRepeatColumn} onChange={e => setNoRepeatColumn(e.target.checked)} />
                Não permitir respostas repetidas na mesma coluna (ranking)
              </label>
            </div>
          )}
        </div>
      )}

      {error && <p className="text-xs text-destructive -mb-1">{error}</p>}
      <div className="flex gap-2 pt-2 border-t border-border">
        <Button size="sm" onClick={handleSave} disabled={!label.trim()}>{editingField ? "Salvar alterações" : "Adicionar campo"}</Button>
        {editingField && <Button size="sm" variant="outline" onClick={onCancelEdit}>Cancelar</Button>}
      </div>
    </div>
  );
}