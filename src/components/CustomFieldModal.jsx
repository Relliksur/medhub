import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Plus, X } from "lucide-react";

const entityTypes = [
  { value: "lead", label: "Lead" },
  { value: "patient", label: "Paciente" },
  { value: "prontuario", label: "Prontuário" },
  { value: "consulta", label: "Consulta" },
];

const fieldTypes = [
  { value: "text", label: "Texto" },
  { value: "number", label: "Número" },
  { value: "date", label: "Data" },
  { value: "dropdown", label: "Dropdown" },
  { value: "boolean", label: "Verdadeiro/Falso" },
  { value: "textarea", label: "Texto Longo" },
];

export default function CustomFieldModal({ open, onClose, field }) {
  const isEdit = !!field;
  const [entityType, setEntityType] = useState(field?.entity || "patient");
  const [fieldLabel, setFieldLabel] = useState(field?.label || "");
  const [fieldType, setFieldType] = useState(field?.type || "text");
  const [options, setOptions] = useState(field?.options || [""]);
  const [required, setRequired] = useState(field?.required || false);
  const [showOnCard, setShowOnCard] = useState(field?.onCard || false);

  const showOptions = fieldType === "dropdown";

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Editar Campo" : "Novo Campo Personalizado"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Entidade *</label>
            <select value={entityType} onChange={e => setEntityType(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
              {entityTypes.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Rótulo do campo *</label>
            <input type="text" value={fieldLabel} onChange={e => setFieldLabel(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Convênio, Tipo Sanguíneo..." />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tipo do campo *</label>
            <select value={fieldType} onChange={e => setFieldType(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
              {fieldTypes.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>

          {showOptions && (
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Opções do dropdown</label>
              <div className="space-y-2 mt-1">
                {options.map((opt, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input type="text" value={opt} onChange={e => setOptions(prev => prev.map((o, j) => j === i ? e.target.value : o))} className="flex-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder={`Opção ${i + 1}`} />
                    {options.length > 1 && (
                      <button onClick={() => setOptions(prev => prev.filter((_, j) => j !== i))} className="p-2 rounded-lg hover:bg-muted">
                        <X className="w-4 h-4 text-muted-foreground" />
                      </button>
                    )}
                  </div>
                ))}
                <button onClick={() => setOptions(prev => [...prev, ""])} className="flex items-center gap-1 text-sm text-primary hover:underline">
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar opção
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <Checkbox checked={required} onCheckedChange={setRequired} />
              <span className="text-sm">Obrigatório</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <Checkbox checked={showOnCard} onCheckedChange={setShowOnCard} />
              <span className="text-sm">Mostrar no card (Kanban)</span>
            </label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={onClose}>{isEdit ? "Salvar" : "Criar Campo"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}