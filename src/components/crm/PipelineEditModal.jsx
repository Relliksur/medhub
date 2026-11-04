import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export default function PipelineEditModal({ open, onClose, pipeline, onSave }) {
  const [name, setName] = useState("");

  useEffect(() => {
    if (pipeline) setName(pipeline.name || "");
  }, [pipeline]);

  const handleSave = () => {
    if (!name.trim()) return;
    onSave({ name: name.trim() });
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar Funil</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome do funil *</label>
            <input type="text" value={name} onChange={e => setName(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Vendas, Implantes..." />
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