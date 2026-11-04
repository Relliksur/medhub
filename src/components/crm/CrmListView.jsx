import React, { useState, useMemo } from "react";
import { Search, Trash2, UserCog, GitBranch, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useCrmStore } from "@/lib/crmStore";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { useClinic } from "@/lib/ClinicContext";
import { usePermissions } from "@/lib/permissions";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";

const qualityConfig = {
  gold: { label: "Ouro", color: "text-amber-600", bg: "bg-amber-50" },
  silver: { label: "Prata", color: "text-slate-600", bg: "bg-slate-100" },
  bronze: { label: "Bronze", color: "text-orange-700", bg: "bg-orange-50" },
};

const PER_PAGE = 15;

// The single "Lista" surface for both leads and patients — a table over the same Contact
// data the Kanban board uses, with search/filter/bulk actions the board doesn't support.
// Detail/edit always goes through the standard LeadModal (passed in via onLeadClick), so
// there's only ever one contact-editing UI in the app, matching the CRM card as the model.
export default function CrmListView({ onLeadClick, defaultTypeFilter = "all" }) {
  const store = useCrmStore();
  const { selectedClinicId } = useClinic();
  const members = useTeamMembers(selectedClinicId);
  const { can } = usePermissions();
  const pipelines = store.getPipelines();
  const allContacts = store.getContacts();

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState(defaultTypeFilter);
  const [pipelineFilter, setPipelineFilter] = useState("all");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [selected, setSelected] = useState([]);
  const [page, setPage] = useState(1);
  const [bulkOwnerOpen, setBulkOwnerOpen] = useState(false);
  const [bulkStageOpen, setBulkStageOpen] = useState(false);
  const [bulkOwnerId, setBulkOwnerId] = useState("");
  const [bulkPipelineId, setBulkPipelineId] = useState("");
  const [bulkStageId, setBulkStageId] = useState("");

  const memberLabel = (id) => {
    const m = members.find(m => m.user_id === id);
    return m ? (m.display_name || m.email) : "—";
  };
  const pipelineName = (id) => pipelines.find(p => p.id === id)?.name || "—";
  const stageName = (pipelineId, stageId) => (store.getStages(pipelineId) || []).find(s => s.id === stageId)?.name || "—";

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return allContacts.filter(c => {
      const matchesSearch = !term
        || c.name?.toLowerCase().includes(term)
        || (c.phone || "").includes(term)
        || (c.instagram || "").toLowerCase().includes(term)
        || (c.email || "").toLowerCase().includes(term);
      const matchesType = typeFilter === "all" || c.type === typeFilter;
      const matchesPipeline = pipelineFilter === "all" || c.pipeline_id === pipelineFilter;
      const matchesOwner = ownerFilter === "all" || (ownerFilter === "none" ? !c.owner_id : c.owner_id === ownerFilter);
      return matchesSearch && matchesType && matchesPipeline && matchesOwner;
    });
  }, [allContacts, search, typeFilter, pipelineFilter, ownerFilter]);

  const totalPages = Math.ceil(filtered.length / PER_PAGE) || 1;
  const paginated = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const allSelected = paginated.length > 0 && paginated.every(c => selected.includes(c.id));

  const toggleSelect = (id) => setSelected(prev => prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]);
  const toggleSelectAll = () => {
    if (allSelected) setSelected(prev => prev.filter(id => !paginated.find(c => c.id === id)));
    else setSelected(prev => [...new Set([...prev, ...paginated.map(c => c.id)])]);
  };
  const selectAllFiltered = () => setSelected(filtered.map(c => c.id));

  const handleBulkDelete = async () => {
    if (!window.confirm(`Mover ${selected.length} contato(s) para a lixeira?`)) return;
    await store.softDeleteContacts(selected);
    setSelected([]);
    toast({ title: "Movido(s) para a lixeira" });
  };

  const handleBulkOwner = async () => {
    await store.bulkUpdateContacts(selected, { owner_id: bulkOwnerId || null }, "Responsável alterado em massa");
    setBulkOwnerOpen(false);
    setSelected([]);
    toast({ title: `Responsável atualizado em ${selected.length} contato(s)` });
  };

  const handleBulkStage = async () => {
    if (!bulkPipelineId || !bulkStageId) return;
    await store.bulkUpdateContacts(
      selected,
      { pipeline_id: bulkPipelineId, stage_id: bulkStageId },
      `Movido em massa para "${stageName(bulkPipelineId, bulkStageId)}"`
    );
    setBulkStageOpen(false);
    setSelected([]);
    toast({ title: `Etapa atualizada em ${selected.length} contato(s)` });
  };

  const bulkStages = bulkPipelineId ? store.getStages(bulkPipelineId) : [];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="Buscar por nome, telefone, Instagram ou e-mail..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full pl-9 pr-4 py-2 text-sm bg-card rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none"
          />
        </div>
        <select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-sm rounded-lg border border-border bg-card">
          <option value="all">Todos os tipos</option>
          <option value="lead">Leads</option>
          <option value="patient">Pacientes</option>
        </select>
        <select value={pipelineFilter} onChange={(e) => { setPipelineFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-sm rounded-lg border border-border bg-card">
          <option value="all">Todos os funis</option>
          {pipelines.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select value={ownerFilter} onChange={(e) => { setOwnerFilter(e.target.value); setPage(1); }} className="px-3 py-2 text-sm rounded-lg border border-border bg-card">
          <option value="all">Todos os responsáveis</option>
          <option value="none">Sem responsável</option>
          {members.filter(m => m.user_id).map(m => <option key={m.id} value={m.user_id}>{m.display_name || m.email}</option>)}
        </select>
        <span className="text-xs text-muted-foreground ml-auto">{filtered.length} contato(s)</span>
        {filtered.length > 0 && (
          <Button size="sm" variant="ghost" className="text-xs h-7" onClick={selectAllFiltered}>Selecionar todos os {filtered.length}</Button>
        )}
      </div>

      {selected.length > 0 && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-primary/5 border border-primary/20 flex-wrap">
          <span className="text-sm font-medium">{selected.length} selecionado(s)</span>
          <div className="flex-1" />
          {can('Pacientes', 'edit') && (
            <>
              <Button size="sm" variant="outline" onClick={() => setBulkOwnerOpen(true)}><UserCog className="w-3.5 h-3.5 mr-1" />Alterar Responsável</Button>
              <Button size="sm" variant="outline" onClick={() => setBulkStageOpen(true)}><GitBranch className="w-3.5 h-3.5 mr-1" />Mover de Etapa</Button>
            </>
          )}
          {can('Pacientes', 'delete') && <Button size="sm" variant="destructive" onClick={handleBulkDelete}><Trash2 className="w-3.5 h-3.5 mr-1" />Excluir</Button>}
          <Button size="sm" variant="ghost" onClick={() => setSelected([])}><X className="w-3.5 h-3.5" /></Button>
        </div>
      )}

      <div className="rounded-lg border border-border overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr className="border-b border-border">
              <th className="w-10 px-3 py-2"><Checkbox checked={allSelected} onCheckedChange={toggleSelectAll} /></th>
              <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome</th>
              <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Contato</th>
              <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tipo</th>
              <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Qualidade</th>
              <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Funil / Etapa</th>
              <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Responsável</th>
            </tr>
          </thead>
          <tbody>
            {paginated.map(c => (
              <tr key={c.id} className="border-b border-border last:border-0 hover:bg-muted/30 cursor-pointer" onClick={() => onLeadClick(c)}>
                <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                  <Checkbox checked={selected.includes(c.id)} onCheckedChange={() => toggleSelect(c.id)} />
                </td>
                <td className="px-3 py-2 font-medium">{c.name}</td>
                <td className="px-3 py-2 text-muted-foreground">{c.phone || (c.instagram ? `@${c.instagram}` : "—")}</td>
                <td className="px-3 py-2">{c.type === "patient" ? "Paciente" : "Lead"}</td>
                <td className="px-3 py-2">
                  <span className={cn("text-xs font-semibold px-2 py-0.5 rounded-full", qualityConfig[c.quality]?.bg, qualityConfig[c.quality]?.color)}>
                    {qualityConfig[c.quality]?.label}
                  </span>
                </td>
                <td className="px-3 py-2 text-muted-foreground">{pipelineName(c.pipeline_id)} / {stageName(c.pipeline_id, c.stage_id)}</td>
                <td className="px-3 py-2 text-muted-foreground">{c.owner_id ? memberLabel(c.owner_id) : "—"}</td>
              </tr>
            ))}
            {paginated.length === 0 && (
              <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground text-sm">Nenhum contato encontrado.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Anterior</Button>
          <span className="text-xs text-muted-foreground">Página {page} de {totalPages}</span>
          <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Próxima</Button>
        </div>
      )}

      <Dialog open={bulkOwnerOpen} onOpenChange={setBulkOwnerOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Alterar Responsável — {selected.length} contato(s)</DialogTitle></DialogHeader>
          <div className="py-4">
            <select value={bulkOwnerId} onChange={(e) => setBulkOwnerId(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-card">
              <option value="">Sem responsável</option>
              {members.filter(m => m.user_id).map(m => <option key={m.id} value={m.user_id}>{m.display_name || m.email}</option>)}
            </select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkOwnerOpen(false)}>Cancelar</Button>
            <Button onClick={handleBulkOwner}>Aplicar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={bulkStageOpen} onOpenChange={setBulkStageOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Mover de Etapa — {selected.length} contato(s)</DialogTitle></DialogHeader>
          <div className="py-4 space-y-3">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Funil</label>
              <select value={bulkPipelineId} onChange={(e) => { setBulkPipelineId(e.target.value); setBulkStageId(""); }} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card">
                <option value="">Selecione...</option>
                {pipelines.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Etapa</label>
              <select value={bulkStageId} onChange={(e) => setBulkStageId(e.target.value)} disabled={!bulkPipelineId} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card">
                <option value="">Selecione...</option>
                {bulkStages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkStageOpen(false)}>Cancelar</Button>
            <Button onClick={handleBulkStage} disabled={!bulkPipelineId || !bulkStageId}>Aplicar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
