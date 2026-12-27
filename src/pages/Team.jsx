import React, { useState, useEffect } from "react";
import { UserPlus, MoreVertical, Mail, Shield, Check, X, Plus, Trash2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import RoleModal from "@/components/RoleModal";
import { useClinic } from "@/lib/ClinicContext";
import { useAuth } from "@/lib/AuthContext";
import { base44 } from "@/api/base44Client";
import { cn } from "@/lib/utils";
import { allModules as modules, permissionsStore } from "@/lib/permissions";
import { toast } from "@/components/ui/use-toast";


const crmExtras = ["create_pipeline", "create_stage", "add_lead"];

const buildPerms = (allowedModules, ops = { view: true, create: true, edit: true, delete: false, export: false }, extras = []) =>
  Object.fromEntries(modules.map(m => {
    const base = allowedModules.includes(m) ? { ...ops } : { view: false, create: false, edit: false, delete: false, export: false };
    if (m === "CRM") extras.forEach(e => { base[e] = true; });
    return [m, base];
  }));

const defaultRolesConfig = [
  { name: "Admin", is_custom: false, description: "Acesso total à clínica", permissions: buildPerms(modules, { view: true, create: true, edit: true, delete: true, export: true }, crmExtras) },
];

export default function Team() {
  const { selectedClinicId, holdingId, isMaster, clinicRole } = useClinic();
  const { user } = useAuth();
  const [members, setMembers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("members");
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editRole, setEditRole] = useState(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [selectedUsers, setSelectedUsers] = useState([]);
  const [invite, setInvite] = useState({ email: "", custom_role_id: "" });
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [roleChangeTarget, setRoleChangeTarget] = useState(null);

  const isAdmin = isMaster || clinicRole === "admin" || user?.role === "admin";

  const sameEmail = (a, b) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

  const canDeleteMember = (m) => {
    if (!isAdmin) return false;
    if (m.user_id === user?.id || sameEmail(m.email, user?.email)) return false;
    if (isMaster) return true;
    // Admin cannot delete other admins or master-assigned members
    return m.role !== "admin";
  };

  const canChangeMemberRole = (m) => {
    if (!isAdmin) return false;
    if (m.user_id === user?.id || sameEmail(m.email, user?.email)) return false;
    if (isMaster) return true;
    return m.role !== "admin";
  };

  useEffect(() => {
    if (selectedClinicId) loadData();
  }, [selectedClinicId, holdingId]);

  // Live-refresh roles/permissions when another admin edits them (Base44 realtime).
  useEffect(() => {
    if (!selectedClinicId) return;
    let unsub;
    try {
      unsub = base44.entities.Role.subscribe((event) => {
        const rid = event?.data?.clinic_id;
        if (event?.type !== "delete" && rid && rid !== selectedClinicId) return;
        loadData({ silent: true });
      });
    } catch {
      /* realtime unavailable */
    }
    return () => { try { unsub?.(); } catch { /* noop */ } };
  }, [selectedClinicId]);

  const loadData = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      let rolesData = await base44.entities.Role.filter({ clinic_id: selectedClinicId });
      if (rolesData.length === 0) {
        for (const dr of defaultRolesConfig) {
          await base44.entities.Role.create({
            clinic_id: selectedClinicId,
            name: dr.name,
            is_custom: dr.is_custom,
            description: dr.description,
            permissions: dr.permissions,
          });
        }
        rolesData = await base44.entities.Role.filter({ clinic_id: selectedClinicId });
      }

      // Fix existing Admin roles missing CRM granular permissions
      for (const r of rolesData) {
        if (r.name === "Admin" && !r.is_custom) {
          const crmPerms = r.permissions?.["CRM"] || {};
          const needsFix = crmExtras.some(e => !crmPerms[e]);
          if (needsFix) {
            const updatedPerms = { ...r.permissions };
            updatedPerms["CRM"] = { ...crmPerms };
            crmExtras.forEach(e => { updatedPerms["CRM"][e] = true; });
            try {
              await base44.entities.Role.update(r.id, { permissions: updatedPerms });
              const idx = rolesData.findIndex(rr => rr.id === r.id);
              if (idx >= 0) rolesData[idx] = { ...r, permissions: updatedPerms };
            } catch (e) {}
          }
        }
      }

      setRoles(rolesData);
      // Keep the in-memory permission store in sync so the current session reflects
      // any saved changes immediately (sidebar simulation, usePermissions, etc.).
      // Only custom roles — the built-in "Admin" keeps its code-level all-access default.
      rolesData.forEach(r => {
        if (r?.is_custom && r?.name && r?.permissions) permissionsStore.updateRolePermissions(r.name, r.permissions);
      });

      const membersData = await base44.entities.ClinicMember.filter({ organization_id: selectedClinicId });
      setMembers(membersData);
      return rolesData;
    } catch (error) {
      console.error("Failed to load team data:", error);
      return [];
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const getRoleName = (member) => {
    if (member.role === "admin") return "Administrador da holding";
    if (member.custom_role_id) {
      const r = roles.find(r => r.id === member.custom_role_id);
      return r?.name || "Personalizada";
    }
    return "Sem função definida";
  };

  const handleSaveRole = async (roleData) => {
    setSaving(true);
    try {
      let savedId = roleData.id;
      if (roleData.id) {
        await base44.entities.Role.update(roleData.id, {
          name: roleData.name,
          description: roleData.description,
          permissions: roleData.permissions,
        });
      } else {
        const created = await base44.entities.Role.create({
          clinic_id: selectedClinicId,
          name: roleData.name,
          is_custom: true,
          description: roleData.description,
          permissions: roleData.permissions,
        });
        savedId = created?.id;
      }
      // Reflect the change right away, then re-fetch the source of truth.
      if (roleData.is_custom !== false) permissionsStore.updateRolePermissions(roleData.name, roleData.permissions);
      const fresh = await loadData();
      setEditRole(prev => (prev ? fresh.find(r => r.id === savedId) || null : prev));
      toast({ title: roleData.id ? "Função atualizada" : "Função criada" });
    } catch (error) {
      console.error("Failed to save role:", error);
      toast({ title: "Erro", description: error.message || "Não foi possível salvar a função.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRole = async (id) => {
    try {
      await base44.entities.Role.delete(id);
      loadData();
    } catch (error) {
      console.error("Failed to delete role:", error);
    }
  };

  // "admin" não é uma função da empresa: é administrar a holding inteira (o servidor confere quem pode conceder)
  const accessOf = (v) => (v === "admin" ? { role: "admin", custom_role_id: null } : { role: "user", custom_role_id: v || null });

  const handleInvite = async () => {
    // Trim + lowercase so this always matches the e-mail the person actually logs in
    // with — a mismatched case here is exactly why a ClinicMember row can never get
    // linked to the user and its status stays stuck on "invited" forever.
    const email = invite.email.trim().toLowerCase();
    if (!email) return;
    setSaving(true);
    try {
      await base44.entities.ClinicMember.create({
        email,
        holding_id: holdingId,
        organization_id: selectedClinicId,
        ...accessOf(invite.custom_role_id),
        status: "invited",
      });
      await base44.users.inviteUser(email, "user");
      setInvite({ email: "", custom_role_id: "" });
      setInviteOpen(false);
      loadData();
    } catch (error) {
      console.error("Failed to invite:", error);
      alert("Erro ao convidar: " + (error.message || "tente novamente"));
    } finally {
      setSaving(false);
    }
  };

  const handleResendInvite = async (member) => {
    try {
      const res = await base44.users.inviteUser(member.email, "user");
      toast(res?.already_active ? { title: "Esta pessoa já tem acesso", description: "Ela entra com a senha que criou. Se esqueceu, use “Esqueci a senha” na tela de entrada." } : { title: "Convite enviado", description: `${member.email} recebe um link para criar a senha.` });
    } catch (error) {
      console.error("Failed to resend invite:", error);
      toast({ title: "Erro", description: error.message || "Não foi possível reenviar o convite.", variant: "destructive" });
    }
  };

  const handleDeleteMember = async (member) => {
    try {
      await base44.entities.ClinicMember.delete(member.id);
      setMembers(prev => prev.filter(m => m.id !== member.id));
      setSelectedUsers(prev => prev.filter(uid => uid !== member.id));
      toast({ title: "Membro removido", description: `${member.email} foi removido da clínica.` });
    } catch (error) {
      console.error("Failed to delete member:", error);
      toast({ title: "Erro", description: error.message || "Não foi possível remover.", variant: "destructive" });
    }
  };

  const handleChangeMemberRole = async (member, customRoleId) => {
    try {
      const updates = accessOf(customRoleId);
      await base44.entities.ClinicMember.update(member.id, updates);
      setMembers(prev => prev.map(m => m.id === member.id ? { ...m, ...updates } : m));
      toast({ title: "Função atualizada" });
    } catch (error) {
      console.error("Failed to change role:", error);
      toast({ title: "Erro", description: error.message || "Não foi possível alterar.", variant: "destructive" });
    }
  };

  const handleRemoveSelected = async () => {
    const toRemove = members.filter(m => selectedUsers.includes(m.id) && canDeleteMember(m));
    for (const m of toRemove) {
      try { await base44.entities.ClinicMember.delete(m.id); } catch (e) {}
    }
    const removedIds = toRemove.map(m => m.id);
    setMembers(prev => prev.filter(m => !removedIds.includes(m.id)));
    setSelectedUsers([]);
  };

  const allUsersSelected = members.length > 0 && members.every(m => selectedUsers.includes(m.id));
  const toggleUser = (id) => setSelectedUsers(prev => prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]);
  const toggleAllUsers = () => {
    if (allUsersSelected) setSelectedUsers([]);
    else setSelectedUsers(members.map(m => m.id));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-8 h-8 border-4 border-border border-t-border rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="page space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Equipe</h1>
        <p className="text-muted-foreground text-sm">Quem entra no sistema e o que cada pessoa pode fazer.</p>
      </div>

      <div className="flex gap-1 p-1 rounded-lg bg-muted w-fit">
        <button onClick={() => setTab("groups")} className={cn("px-4 py-1.5 rounded-md text-sm font-medium transition-colors", tab === "groups" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}>
          Funções
        </button>
        <button onClick={() => setTab("members")} className={cn("px-4 py-1.5 rounded-md text-sm font-medium transition-colors", tab === "members" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}>
          Pessoas ({members.length})
        </button>
      </div>

      {tab === "groups" && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-sm text-muted-foreground">Cada função diz o que a pessoa pode ver e fazer nesta empresa.</p>
            <Button size="sm" onClick={() => { setEditRole(null); setRoleModalOpen(true); }}><Plus className="w-4 h-4 mr-1" />Nova função</Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {roles.map((role) => (
              <div key={role.id} className="p-4 rounded-xl border border-border bg-card hover:shadow-md transition-shadow cursor-pointer group" onClick={() => { setEditRole(role); setRoleModalOpen(true); }}>
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <div className="p-2 rounded-lg bg-primary/10">
                      <Shield className="w-4 h-4 text-primary" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold">{role.name}</p>
                      <p className="text-xs text-muted-foreground">{members.filter(m => m.custom_role_id === role.id).length} {members.filter(m => m.custom_role_id === role.id).length === 1 ? "pessoa" : "pessoas"}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {role.is_custom && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-primary/10 text-primary">Custom</span>}
                    <button onClick={(e) => { e.stopPropagation(); setEditRole(role); setRoleModalOpen(true); }} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-primary transition-colors" title="Editar">
                      <Pencil className="w-4 h-4" />
                    </button>
                    {role.is_custom && (
                      <button onClick={(e) => { e.stopPropagation(); handleDeleteRole(role.id); }} className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors" title="Excluir">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">{role.description}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-border bg-card overflow-hidden overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider sticky left-0 bg-muted/50">Módulo</th>
                  {roles.map(r => (
                    <th key={r.id} className="text-center px-3 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider min-w-[80px]">{r.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {modules.map((mod) => (
                  <tr key={mod} className="border-b border-border last:border-0">
                    <td className="px-4 py-3 text-sm font-medium sticky left-0 bg-card">{mod}</td>
                    {roles.map(r => (
                      <td key={r.id} className="text-center px-3 py-3">
                        {r.permissions?.[mod]?.view ? (
                          <Check className="w-4 h-4 text-success mx-auto" />
                        ) : (
                          <X className="w-4 h-4 text-muted-foreground/30 mx-auto" />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "members" && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-sm text-muted-foreground">{members.length} {members.length === 1 ? "pessoa" : "pessoas"} nesta empresa</p>
            <Button size="sm" onClick={() => setInviteOpen(true)}><UserPlus className="w-4 h-4 mr-1" />Convidar pessoa</Button>
          </div>

          {selectedUsers.length > 0 && (
            <div className="flex items-center justify-between p-3 rounded-lg bg-primary/10 border border-primary/20">
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium">{selectedUsers.length} selecionado(s)</span>
                <button onClick={() => setSelectedUsers([])} className="text-muted-foreground hover:text-foreground">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <Button variant="destructive" size="sm" onClick={handleRemoveSelected}>Remover</Button>
            </div>
          )}

          {members.length === 0 ? (
            <div className="text-center py-16">
              <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-3">
                <UserPlus className="w-7 h-7 text-primary" />
              </div>
              <p className="text-sm font-medium mb-1">Nenhum membro na equipe</p>
              <p className="text-xs text-muted-foreground mb-4">Convide membros para colaborar nesta clínica.</p>
              <Button size="sm" onClick={() => setInviteOpen(true)}><UserPlus className="w-4 h-4 mr-1" />Convidar pessoa</Button>
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-card overflow-hidden overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    <th className="px-4 py-3 w-10">
                      <Checkbox checked={allUsersSelected} onCheckedChange={toggleAllUsers} />
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Membro</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Cargo</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                    <th className="px-4 py-3 w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.id} className={cn("border-b border-border last:border-0 hover:bg-muted/30", selectedUsers.includes(m.id) && "bg-primary/5")}>
                      <td className="px-4 py-3">
                        <Checkbox checked={selectedUsers.includes(m.id)} onCheckedChange={() => toggleUser(m.id)} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold text-sm">
                            {m.email.split("@")[0].split(".").map(n => n[0]).join("").slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <p className="text-sm font-medium">{m.email.split("@")[0]}</p>
                            <p className="text-xs text-muted-foreground flex items-center gap-1">
                              <Mail className="w-3 h-3" />
                              {m.email}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm">{getRoleName(m)}</td>
                      <td className="px-4 py-3">
                        <span className={cn("text-xs font-semibold px-2 py-1 rounded-full", m.status === "active" ? "bg-success/10 text-success" : "bg-warning/10 text-warning")}>
                          {m.status === "active" ? "Ativo" : "Convidado"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button className="p-1.5 rounded-lg hover:bg-muted">
                              <MoreVertical className="w-4 h-4 text-muted-foreground" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {isAdmin && (
                              <DropdownMenuItem onClick={() => handleResendInvite(m)}>Enviar convite de acesso</DropdownMenuItem>
                            )}
                            {canChangeMemberRole(m) && (
                              <DropdownMenuItem onClick={() => setRoleChangeTarget(m)}>
                                <Shield className="w-3.5 h-3.5 mr-2" />Alterar função
                              </DropdownMenuItem>
                            )}
                            {canDeleteMember(m) && (
                              <DropdownMenuItem className="text-destructive" onClick={() => setDeleteTarget(m)}>
                                <Trash2 className="w-3.5 h-3.5 mr-2" />Remover
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <RoleModal key={editRole?.id || "new"} open={roleModalOpen} onClose={() => setRoleModalOpen(false)} role={editRole} onSave={handleSaveRole} onDelete={handleDeleteRole} />

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Convidar pessoa</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">E-mail *</label>
              <input type="email" value={invite.email} onChange={e => setInvite({ ...invite, email: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="email@exemplo.com" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Função</label>
              <select value={invite.custom_role_id} onChange={e => setInvite({ ...invite, custom_role_id: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                <option value="">Escolher depois (entra sem acesso)</option>
                <option value="admin">Administrador: vê todas as empresas da holding e configura tudo</option>
                {roles.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            <p className="text-xs text-muted-foreground">O usuário receberá um convite por e-mail. Ao se cadastrar, terá acesso a esta clínica.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInviteOpen(false)}>Cancelar</Button>
            <Button onClick={handleInvite} disabled={saving || !invite.email.trim()}>{saving ? "Enviando..." : "Enviar convite"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Remover membro</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2">
            Tem certeza que deseja remover <strong className="text-foreground">{deleteTarget?.email}</strong> desta clínica? Esta ação não pode ser desfeita.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancelar</Button>
            <Button variant="destructive" onClick={() => { handleDeleteMember(deleteTarget); setDeleteTarget(null); }}>
              <Trash2 className="w-4 h-4 mr-2" />Remover
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!roleChangeTarget} onOpenChange={() => setRoleChangeTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Alterar função de {roleChangeTarget?.email}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Função</label>
              <select
                value={roleChangeTarget?.role === "admin" ? "admin" : roleChangeTarget?.custom_role_id || ""}
                onChange={e => setRoleChangeTarget({ ...roleChangeTarget, ...accessOf(e.target.value) })}
                className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none"
              >
                <option value="">Escolher depois (entra sem acesso)</option>
                <option value="admin">Administrador: vê todas as empresas da holding e configura tudo</option>
                {roles.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            <p className="text-xs text-muted-foreground">Quem não é administrador vê só esta empresa, e só o que a função libera.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRoleChangeTarget(null)}>Cancelar</Button>
            <Button onClick={() => { handleChangeMemberRole(roleChangeTarget, roleChangeTarget?.role === "admin" ? "admin" : roleChangeTarget?.custom_role_id || ""); setRoleChangeTarget(null); }}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}