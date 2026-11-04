import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const colorOptions = ["#6366f1", "#3b82f6", "#0ea5e9", "#14b8a6", "#10b981", "#f59e0b", "#f97316", "#ef4444", "#ec4899", "#8b5cf6", "#6b7280"];

export default function StageEditModal({ open, onClose, stage, onSave }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState("#6366f1");

  useEffect(() => {
    if (stage) {
      setName(stage.name || "");
      setColor(stage.color || "#6366f1");
    }
  }, [stage]);

  const handleSave = () => {
    if (!name.trim()) return;
    onSave({ name: name.trim(), color });
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar Etapa</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome da etapa *</label>
            <input type="text" value={name} onChange={e => setName(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Agendamento, Triagem..." />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Cor</label>
            <div className="flex gap-2 flex-wrap mt-2">
              {colorOptions.map(c => (
                <button key={c} onClick={() => setColor(c)} className={cn("w-8 h-8 rounded-full transition-all", color === c ? "ring-2 ring-offset-2 ring-ring scale-110" : "hover:scale-105")} style={{ backgroundColor: c }} />
              ))}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSave} disabled={!name.trim()}>Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}