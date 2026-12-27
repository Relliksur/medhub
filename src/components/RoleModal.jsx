import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ROLE_PRESETS, allModules as modules, permissionsStore } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { Trash2 } from "lucide-react";

const operations = ["view", "create", "edit", "delete", "export"];
const opLabels = { view: "Ver", create: "Criar", edit: "Editar", delete: "Excluir", export: "Exportar" };

const crmGranular = [
  { key: "create_pipeline", label: "Criar pipelines" },
  { key: "create_stage", label: "Criar etapas" },
  { key: "add_lead", label: "Adicionar leads" },
];

// Deep clone so toggling checkboxes never mutates the shared role.permissions object.
const clone = (obj) => (obj ? JSON.parse(JSON.stringify(obj)) : obj);

const resolveInitialPerms = (role) => {
  if (role?.permissions) return clone(role.permissions);
  if (role) return clone(permissionsStore.getRolePermissions(role.name));
  return permissionsStore.blankPerms();
};

export default function RoleModal({ open, onClose, role, onSave, onDelete }) {
  const isEdit = !!role;
  const [name, setName] = useState(role?.name || "");
  const [description, setDescription] = useState(role?.description || "");
  const [permissions, setPermissions] = useState(() => resolveInitialPerms(role));
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Re-sync the form every time the modal is opened (or points at a different role).
  // Without this, reopening a role after an edit shows the previous form state
  // instead of what is actually saved.
  useEffect(() => {
    if (!open) return;
    setName(role?.name || "");
    setDescription(role?.description || "");
    setPermissions(resolveInitialPerms(role));
    setConfirmDelete(false);
  }, [open, role]);

  const togglePerm = (mod, op) => {
    setPermissions(prev => ({ ...prev, [mod]: { ...(prev[mod] || {}), [op]: !prev[mod]?.[op] } }));
  };

  const handleSave = () => {
    if (name.trim()) {
      onSave?.({ id: role?.id, name, description, permissions, is_custom: role ? role.is_custom : true });
    }
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Editar função" : "Nova função"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-4">
          {!isEdit && (
            <div>
              <p className="text-sm font-medium">Começar de um modelo</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {ROLE_PRESETS.map((r) => (
                  <button key={r.name} type="button" aria-pressed={name === r.name} onClick={() => { setName(r.name); setDescription(r.description); setPermissions(clone(r.permissions)); }}
                    className={cn("rounded-lg border p-3 text-left transition-colors hover:bg-accent", name === r.name ? "border-primary/50 bg-primary/10" : "border-border")}>
                    <span className="block text-sm font-medium">{r.name}</span><span className="mt-0.5 block text-xs text-muted-foreground">{r.description}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome da Função *</label>
              <input type="text" value={name} onChange={e => setName(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Consultor Sênior" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Descrição</label>
              <input type="text" value={description} onChange={e => setDescription(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Breve descrição" />
            </div>
          </div>

          <div>
            <p className="text-sm font-medium mb-2">Permissões por módulo</p>
            <p className="text-xs text-muted-foreground mb-3">O que não estiver marcado fica bloqueado.</p>
            <div className="rounded-lg border border-border overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider sticky left-0 bg-muted/50">Módulo</th>
                    {operations.map(op => (
                      <th key={op} className="text-center px-2 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider min-w-[60px]">{opLabels[op]}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {modules.map(mod => (
                    <tr key={mod} className={cn("border-b border-border last:border-0", mod === "CRM" && "bg-primary/5")}>
                      <td className="px-3 py-2 text-sm font-medium sticky left-0 bg-card">{mod}</td>
                      {operations.map(op => (
                        <td key={op} className="text-center px-2 py-2">
                          <Checkbox checked={permissions[mod]?.[op] || false} onCheckedChange={() => togglePerm(mod, op)} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="p-4 rounded-lg border border-border bg-muted/30">
            <p className="text-sm font-medium mb-1">Permissões específicas do CRM</p>
            <p className="text-xs text-muted-foreground mb-3">Ações que só existem no CRM.</p>
            <div className="flex gap-5 flex-wrap">
              {crmGranular.map(g => (
                <label key={g.key} className="flex items-center gap-2 text-sm cursor-pointer">
                  <Checkbox checked={permissions["CRM"]?.[g.key] || false} onCheckedChange={() => togglePerm("CRM", g.key)} />
                  {g.label}
                </label>
              ))}
            </div>
          </div>
        </div>
        <DialogFooter>
          {isEdit && role?.is_custom && !confirmDelete && (
            <Button variant="destructive" onClick={() => setConfirmDelete(true)} className="mr-auto">
              <Trash2 className="w-4 h-4 mr-1" />Excluir
            </Button>
          )}
          {confirmDelete ? (
            <>
              <span className="text-sm text-muted-foreground mr-auto">Confirmar exclusão?</span>
              <Button variant="outline" onClick={() => setConfirmDelete(false)}>Cancelar</Button>
              <Button variant="destructive" onClick={() => { onDelete?.(role.id); setConfirmDelete(false); onClose(); }}>
                <Trash2 className="w-4 h-4 mr-1" />Excluir
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={onClose}>Cancelar</Button>
              <Button onClick={handleSave}>{isEdit ? "Salvar" : "Criar função"}</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}