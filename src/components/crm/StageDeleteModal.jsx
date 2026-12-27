import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";

export default function StageDeleteModal({ open, onClose, stage, stages, leadCount, onDelete }) {
  const [destStageId, setDestStageId] = useState("");
  const otherStages = stages.filter(s => s.id !== stage?.id);

  useEffect(() => {
    if (open) setDestStageId(otherStages[0]?.id || "");
  }, [open, stage]);

  const handleDelete = () => {
    onDelete(destStageId || null);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-destructive" />
            Excluir Etapa
          </DialogTitle>
          <DialogDescription>
            {leadCount > 0
              ? "Os leads desta etapa serão movidos para a etapa de destino escolhida."
              : "Esta etapa não contém leads e será removida permanentemente."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          {leadCount > 0 ? (
            <div>
              <p className="text-sm text-muted-foreground mb-2">
                Esta etapa contém <strong className="text-foreground">{leadCount} lead(s)</strong>. Escolha para qual etapa eles serão movidos:
              </p>
              <select value={destStageId} onChange={e => setDestStageId(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                {otherStages.length === 0 && <option value="">Nenhuma etapa disponível</option>}
                {otherStages.map(s => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Tem certeza que deseja excluir a etapa <strong className="text-foreground">{stage?.name}</strong>?</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button variant="destructive" onClick={handleDelete} disabled={leadCount > 0 && !destStageId}>Excluir Etapa</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}