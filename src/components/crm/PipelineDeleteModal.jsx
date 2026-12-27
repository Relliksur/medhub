import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";

export default function PipelineDeleteModal({ open, onClose, pipeline, pipelines, stagesByPipeline, leadCount, onDelete }) {
  const [destPipelineId, setDestPipelineId] = useState("");
  const [destStageId, setDestStageId] = useState("");
  const otherPipelines = pipelines.filter(p => p.id !== pipeline?.id);
  const destStages = destPipelineId ? (stagesByPipeline[destPipelineId] || []) : [];

  useEffect(() => {
    if (open) {
      const firstOther = otherPipelines[0];
      setDestPipelineId(firstOther?.id || "");
      setDestStageId(firstOther ? (stagesByPipeline[firstOther.id]?.[0]?.id || "") : "");
    }
  }, [open, pipeline]);

  useEffect(() => {
    if (destPipelineId) {
      setDestStageId(stagesByPipeline[destPipelineId]?.[0]?.id || "");
    }
  }, [destPipelineId]);

  const handleDelete = () => {
    onDelete(destPipelineId || null, destStageId || null);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-destructive" />
            Excluir Funil
          </DialogTitle>
          <DialogDescription>
            {leadCount > 0
              ? "Os leads deste funil serão movidos para o funil e etapa de destino escolhidos."
              : "Este funil não contém leads e será removido permanentemente com todas as suas etapas."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          {leadCount > 0 ? (
            <>
              <p className="text-sm text-muted-foreground">
                Este funil contém <strong className="text-foreground">{leadCount} lead(s)</strong>. Escolha o destino:
              </p>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Funil de destino</label>
                <select value={destPipelineId} onChange={e => setDestPipelineId(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                  {otherPipelines.length === 0 && <option value="">Nenhum funil disponível</option>}
                  {otherPipelines.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              {destPipelineId && (
                <div>
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Etapa de destino</label>
                  <select value={destStageId} onChange={e => setDestStageId(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                    {destStages.length === 0 && <option value="">Nenhuma etapa disponível</option>}
                    {destStages.map(s => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Tem certeza que deseja excluir o funil <strong className="text-foreground">{pipeline?.name}</strong> e todas as suas etapas?</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button variant="destructive" onClick={handleDelete} disabled={leadCount > 0 && (!destPipelineId || !destStageId)}>Excluir Funil</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}