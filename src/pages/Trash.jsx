import React, { useState } from "react";
import { Trash2, RotateCcw, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useCrmStore, useCrmSync } from "@/lib/crmStore";
import { useClinic } from "@/lib/ClinicContext";
import { toast } from "@/components/ui/use-toast";

export default function TrashPage() {
  const store = useCrmStore();
  const { selectedClinicId, holdingId } = useClinic();
  useCrmSync(selectedClinicId, holdingId);
  const trashed = store.getTrashedContacts();
  const [selected, setSelected] = useState([]);

  const toggleSelect = (id) => setSelected(prev => prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]);
  const allSelected = trashed.length > 0 && trashed.every(c => selected.includes(c.id));
  const toggleSelectAll = () => setSelected(allSelected ? [] : trashed.map(c => c.id));

  const handleRestore = async (ids) => {
    await store.restoreContacts(ids);
    setSelected(prev => prev.filter(id => !ids.includes(id)));
    toast({ title: `${ids.length} contato(s) restaurado(s)` });
  };

  const handlePermanentDelete = async (ids) => {
    if (!window.confirm(`Excluir ${ids.length} contato(s) permanentemente? Essa ação não pode ser desfeita.`)) return;
    await store.permanentlyDeleteContacts(ids);
    setSelected(prev => prev.filter(id => !ids.includes(id)));
    toast({ title: `${ids.length} contato(s) excluído(s) permanentemente` });
  };

  if (store.isLoading()) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 max-w-[1400px] mx-auto">
      <div>
        <h1 className="text-2xl font-heading font-bold flex items-center gap-2"><Trash2 className="w-6 h-6" />Lixeira</h1>
        <p className="text-muted-foreground text-sm">{trashed.length} contato(s) na lixeira. Restaure ou exclua definitivamente.</p>
      </div>

      {selected.length > 0 && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-primary/5 border border-primary/20">
          <span className="text-sm font-medium">{selected.length} selecionado(s)</span>
          <div className="flex-1" />
          <Button size="sm" variant="outline" onClick={() => handleRestore(selected)}><RotateCcw className="w-3.5 h-3.5 mr-1" />Restaurar</Button>
          <Button size="sm" variant="destructive" onClick={() => handlePermanentDelete(selected)}><Trash2 className="w-3.5 h-3.5 mr-1" />Excluir Definitivamente</Button>
        </div>
      )}

      {trashed.length === 0 ? (
        <div className="text-center py-16 rounded-xl border border-dashed border-border">
          <Trash2 className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">A lixeira está vazia.</p>
        </div>
      ) : (
        <div className="rounded-lg border border-border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr className="border-b border-border">
                <th className="w-10 px-3 py-2"><Checkbox checked={allSelected} onCheckedChange={toggleSelectAll} /></th>
                <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome</th>
                <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Contato</th>
                <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Excluído em</th>
                <th className="text-right px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Ações</th>
              </tr>
            </thead>
            <tbody>
              {trashed.map(c => (
                <tr key={c.id} className="border-b border-border last:border-0">
                  <td className="px-3 py-2"><Checkbox checked={selected.includes(c.id)} onCheckedChange={() => toggleSelect(c.id)} /></td>
                  <td className="px-3 py-2 font-medium">{c.name}</td>
                  <td className="px-3 py-2 text-muted-foreground">{c.phone || (c.instagram ? `@${c.instagram}` : "—")}</td>
                  <td className="px-3 py-2 text-muted-foreground">{c.deleted_at ? new Date(c.deleted_at).toLocaleString("pt-BR") : "—"}</td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="outline" onClick={() => handleRestore([c.id])}><RotateCcw className="w-3.5 h-3.5 mr-1" />Restaurar</Button>
                      <Button size="sm" variant="destructive" onClick={() => handlePermanentDelete([c.id])}><Trash2 className="w-3.5 h-3.5" /></Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-muted-foreground flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" />Excluir definitivamente não pode ser desfeito.</p>
    </div>
  );
}
