import React, { useState, useEffect } from "react";
import { Building2, Plus, Building, Mail, ChevronDown, ChevronRight, Settings as SettingsIcon, LogIn, Trash2, AlertTriangle, Layers, LayoutDashboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/AuthContext";
import { cn } from "@/lib/utils";

export default function Holdings() {
  const { holdings, reload, selectClinic } = useClinic();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [expanded, setExpanded] = useState({});
  const [orgsByHolding, setOrgsByHolding] = useState({});
  const [newHoldingOpen, setNewHoldingOpen] = useState(false);
  const [newOrgOpen, setNewOrgOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [activeHoldingId, setActiveHoldingId] = useState(null);
  const [newHolding, setNewHolding] = useState({ name: "" });
  const [newOrg, setNewOrg] = useState({ name: "", specialty: "" });
  const [invite, setInvite] = useState({ email: "", role: "admin" });
  const [loading, setLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    loadAllOrgs();
  }, [holdings]);

  const loadAllOrgs = async () => {
    const orgs = {};
    for (const h of holdings) {
      try {
        const list = await base44.entities.Organization.filter({ holding_id: h.id });
        orgs[h.id] = list;
      } catch (e) {
        orgs[h.id] = [];
      }
    }
    setOrgsByHolding(orgs);
  };

  const toggleHolding = (id) => {
    setExpanded(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCreateHolding = async () => {
    if (!newHolding.name.trim()) return;
    setLoading(true);
    try {
      await base44.entities.Holding.create({
        name: newHolding.name,
        master_user_id: user.id,
        status: "active",
      });
      setNewHolding({ name: "" });
      setNewHoldingOpen(false);
      reload();
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateOrg = async () => {
    if (!newOrg.name.trim() || !activeHoldingId) return;
    setLoading(true);
    try {
      await base44.entities.Organization.create({
        name: newOrg.name,
        holding_id: activeHoldingId,
        status: "active",
        onboarding_data: { specialty: newOrg.specialty },
      });
      setNewOrg({ name: "", specialty: "" });
      setNewOrgOpen(false);
      loadAllOrgs();
      reload();
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleInvite = async () => {
    if (!invite.email.trim() || !activeHoldingId) return;
    setLoading(true);
    try {
      // Find the first org in this holding to assign the admin
      const orgs = orgsByHolding[activeHoldingId] || [];
      if (orgs.length === 0) {
        alert("Crie uma clínica antes de convidar um usuário.");
        setLoading(false);
        return;
      }
      const orgId = orgs[0].id;

      // Create ClinicMember record (links by email until user registers)
      await base44.entities.ClinicMember.create({
        email: invite.email,
        holding_id: activeHoldingId,
        organization_id: orgId,
        role: invite.role,
        status: "invited",
      });

      // Send invitation via platform (always app-level "user"; clinic-level role is in ClinicMember)
      await base44.users.inviteUser(invite.email, "user");

      setInvite({ email: "", role: "admin" });
      setInviteOpen(false);
    } catch (e) {
      console.error(e);
      alert("Erro ao convidar usuário: " + (e.message || "tente novamente"));
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.type === "clinic") {
        // Delete clinic members for this org, then the org
        try { await base44.entities.ClinicMember.deleteMany({ organization_id: deleteTarget.id }); } catch (e) {}
        await base44.entities.Organization.delete(deleteTarget.id);
        loadAllOrgs();
      } else if (deleteTarget.type === "holding") {
        // Delete all clinics + members in this holding, then the holding
        const orgs = orgsByHolding[deleteTarget.id] || [];
        for (const o of orgs) {
          try { await base44.entities.ClinicMember.deleteMany({ organization_id: o.id }); } catch (e) {}
          try { await base44.entities.Organization.delete(o.id); } catch (e) {}
        }
        try { await base44.entities.ClinicMember.deleteMany({ holding_id: deleteTarget.id }); } catch (e) {}
        await base44.entities.Holding.delete(deleteTarget.id);
        reload();
      }
      setDeleteTarget(null);
    } catch (e) {
      console.error(e);
      alert("Erro ao excluir: " + (e.message || "tente novamente"));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="page space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Holdings</h1>
          <p className="text-muted-foreground text-sm">Gerencie clientes, clínicas e convites</p>
        </div>
        <Button onClick={() => setNewHoldingOpen(true)}><Plus className="w-4 h-4 mr-1" />Nova Holding</Button>
      </div>

      {holdings.length === 0 ? (
        <div className="text-center py-20">
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <Building2 className="w-8 h-8 text-primary" />
          </div>
          <h2 className="text-lg font-heading font-semibold mb-1">Nenhuma holding criada</h2>
          <p className="text-muted-foreground text-sm mb-4">Crie a primeira holding para começar a adicionar clínicas e usuários.</p>
          <Button onClick={() => setNewHoldingOpen(true)}><Plus className="w-4 h-4 mr-1" />Criar Holding</Button>
        </div>
      ) : (
        <div className="space-y-3">
          {holdings.map(h => {
            const orgs = orgsByHolding[h.id] || [];
            const isExpanded = expanded[h.id];
            return (
              <div key={h.id} className="rounded-xl border border-border bg-card overflow-hidden">
                <button
                  onClick={() => toggleHolding(h.id)}
                  className="w-full flex items-center justify-between p-4 hover:bg-muted/30 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-lg bg-primary/10">
                      <Building2 className="w-5 h-5 text-primary" />
                    </div>
                    <div className="text-left">
                      <p className="text-sm font-semibold">{h.name}</p>
                      <p className="text-xs text-muted-foreground">{orgs.length} clínica(s)</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={cn("text-xs font-semibold px-2 py-1 rounded-full", h.status === "active" ? "bg-success/10 text-success" : "bg-warning/10 text-warning")}>
                      {h.status === "active" ? "Ativa" : "Suspensa"}
                    </span>
                    {isExpanded && (
                      <button
                        onClick={(e) => { e.stopPropagation(); setDeleteTarget({ type: "holding", id: h.id, name: h.name }); }}
                        className="p-1.5 rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                        title="Excluir holding"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                    {isExpanded ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
                  </div>
                </button>

                {isExpanded && (
                  <div className="border-t border-border p-4 space-y-2 bg-muted/20">
                    {orgs.length === 0 ? (
                      <p className="text-sm text-muted-foreground text-center py-4">Nenhuma clínica nesta holding.</p>
                    ) : (
                      orgs.map(o => (
                        <div key={o.id} className="flex items-center gap-3 p-3 rounded-lg bg-card border border-border">
                          <div className="p-2 rounded-lg bg-primary/5">
                            <Building className="w-4 h-4 text-primary" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium">{o.name}</p>
                            <p className="text-xs text-muted-foreground">{o.onboarding_data?.specialty || "Geral"}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <Button size="sm" variant="outline" onClick={() => { selectClinic(o.id); navigate("/"); }}>
                              <LogIn className="w-3.5 h-3.5 mr-1" />Entrar
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => { selectClinic(o); navigate("/settings"); }}>
                              <SettingsIcon className="w-3.5 h-3.5 mr-1" />Customizar
                            </Button>
                            <button
                              onClick={() => setDeleteTarget({ type: "clinic", id: o.id, name: o.name, holdingId: h.id })}
                              className="p-1.5 rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                              title="Excluir clínica"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                            <span className={cn("text-xs font-semibold px-2 py-1 rounded-full", o.status === "active" ? "bg-success/10 text-success" : o.status === "suspended" ? "bg-destructive/10 text-destructive" : "bg-warning/10 text-warning")}>
                              {o.status === "active" ? "Ativa" : o.status === "suspended" ? "Suspensa" : "Onboarding"}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                    <div className="flex gap-2 pt-2 flex-wrap">
                      <Button size="sm" variant="outline" onClick={() => { setActiveHoldingId(h.id); setNewOrgOpen(true); }}>
                        <Plus className="w-3.5 h-3.5 mr-1" />Nova Clínica
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => { setActiveHoldingId(h.id); setInviteOpen(true); }}>
                        <Mail className="w-3.5 h-3.5 mr-1" />Convidar Admin
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => navigate("/holding-crm")}>
                        <Layers className="w-3.5 h-3.5 mr-1" />CRM da Holding
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => navigate("/holding-dashboard")}>
                        <LayoutDashboard className="w-3.5 h-3.5 mr-1" />Dashboard da Holding
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* New Holding Modal */}
      <Dialog open={newHoldingOpen} onOpenChange={setNewHoldingOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Nova Holding</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome da Holding *</label>
              <input type="text" value={newHolding.name} onChange={e => setNewHolding({ ...newHolding, name: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Grupo Saúde SP" />
            </div>
            <p className="text-xs text-muted-foreground">A holding é o grupo que gerencia uma ou mais clínicas. Você poderá adicionar clínicas e convidar usuários após criar.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewHoldingOpen(false)}>Cancelar</Button>
            <Button onClick={handleCreateHolding} disabled={loading || !newHolding.name.trim()}>Criar Holding</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* New Organization Modal */}
      <Dialog open={newOrgOpen} onOpenChange={setNewOrgOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Nova Clínica</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome da Clínica *</label>
              <input type="text" value={newOrg.name} onChange={e => setNewOrg({ ...newOrg, name: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Clínica Centro" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Especialidade</label>
              <input type="text" value={newOrg.specialty} onChange={e => setNewOrg({ ...newOrg, specialty: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Odontologia, Estética..." />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewOrgOpen(false)}>Cancelar</Button>
            <Button onClick={handleCreateOrg} disabled={loading || !newOrg.name.trim()}>Criar Clínica</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Invite Admin Modal */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Convidar Usuário</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">E-mail *</label>
              <input type="email" value={invite.email} onChange={e => setInvite({ ...invite, email: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="email@exemplo.com" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Cargo</label>
              <select value={invite.role} onChange={e => setInvite({ ...invite, role: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                <option value="admin">Admin (gerencia a clínica)</option>
                <option value="user">Usuário (acesso limitado)</option>
              </select>
            </div>
            <p className="text-xs text-muted-foreground">O usuário receberá um convite por e-mail. Ao se cadastrar, terá acesso à primeira clínica da holding.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInviteOpen(false)}>Cancelar</Button>
            <Button onClick={handleInvite} disabled={loading || !invite.email.trim()}>Enviar Convite</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Delete Confirmation Modal */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-destructive/10">
                <AlertTriangle className="w-5 h-5 text-destructive" />
              </div>
              <DialogTitle>Excluir {deleteTarget?.type === "holding" ? "Holding" : "Clínica"}</DialogTitle>
            </div>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-sm">
              Tem certeza que deseja excluir <strong>{deleteTarget?.name}</strong>?
            </p>
            {deleteTarget?.type === "holding" ? (
              <p className="text-xs text-muted-foreground">
                Todas as clínicas e membros vinculados a esta holding serão removidos permanentemente. Esta ação não pode ser desfeita.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Todos os membros vinculados a esta clínica serão removidos. Esta ação não pode ser desfeita.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancelar</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting ? "Excluindo..." : "Excluir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}