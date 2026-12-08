import React, { useState, useEffect } from "react";
import { Building, Palette, LayoutGrid, FormInput, Plus, Check, Trash2, Building2, Loader2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";
import { useAuth } from "@/lib/AuthContext";
import CompanyEditModal from "@/components/CompanyEditModal";

const moduleList = [
  "Dashboard", "Pacientes", "Prontuário", "Agenda", "CRM & Vendas",
  "Comunicação", "Marketing", "Financeiro", "Equipe", "Configurações",
  "Agentes de IA", "Automações",
];

const tabs = [
  { id: "holding", label: "Holding", icon: Building2 },
  { id: "company", label: "Empresa", icon: Building },
  { id: "appearance", label: "Aparência", icon: Palette },
  { id: "modules", label: "Módulos", icon: LayoutGrid },
  { id: "fields", label: "Campos Personalizados", icon: FormInput },
];

const entityLabels = {
  lead: "Lead", patient: "Paciente", prontuario: "Prontuário", empresa: "Empresa", consulta: "Consulta", user: "Usuário",
};

const fieldTypeLabels = {
  text: "Texto", number: "Número", date: "Data", dropdown: "Dropdown", boolean: "V/F", textarea: "Texto Longo",
  radio: "Múltipla escolha", checkbox: "Caixas de seleção", linear_scale: "Escala linear", rating: "Classificação",
};

export default function Settings() {
  const { holdings, selectedClinic, selectedClinicId, holdingId, reload } = useClinic();
  const { user } = useAuth();
  const [tab, setTab] = useState("holding");
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [customFields, setCustomFields] = useState([]);
  const [selectedFields, setSelectedFields] = useState([]);
  const [fieldModalOpen, setFieldModalOpen] = useState(false);
  const [editField, setEditField] = useState(null);
  const [newField, setNewField] = useState({ field_name: "", field_label: "", field_type: "text", options: [], required: false, show_on_card: false, entity_type: "lead" });
  const [newCompanyOpen, setNewCompanyOpen] = useState(false);
  const [editingOrg, setEditingOrg] = useState(null);
  const [newCompany, setNewCompany] = useState({ name: "", specialty: "" });
  const [orgs, setOrgs] = useState([]);

  const [holdingForm, setHoldingForm] = useState({ name: "", patient_label: "Paciente", lead_label: "Lead", crm_label: "CRM & Vendas", reports_label: "Relatórios", company_label: "Clínica", holding_label: "Holding", system_name: "RubroCRM", primary_color: "#B5203A", language: "pt-BR" });
  const [companyForm, setCompanyForm] = useState({ name: "", cnpj: "", phone: "", email: "", address: "", specialty: "" });
  const [moduleStates, setModuleStates] = useState(Object.fromEntries(moduleList.map(m => [m, true])));

  const currentHolding = holdings.find(h => h.id === holdingId);

  useEffect(() => {
    if (holdingId) loadAll();
    else setLoading(false);
  }, [holdingId, selectedClinicId]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const promises = [base44.entities.CustomFieldDefinition.filter({ holding_id: holdingId })];
      if (holdingId) promises.push(base44.entities.Organization.filter({ holding_id: holdingId }));
      const [fields, orgList] = await Promise.all(promises);
      setCustomFields(fields);
      if (orgList) setOrgs(orgList);

      if (currentHolding) {
        const c = currentHolding.customization || {};
        setHoldingForm({
          name: currentHolding.name || "",
          patient_label: c.patient_label || "Paciente",
          lead_label: c.tab_names?.lead || "Lead",
          crm_label: c.tab_names?.crm || "CRM & Vendas",
          reports_label: c.tab_names?.reports || "Relatórios",
          company_label: c.tab_names?.company || "Clínica",
          holding_label: c.tab_names?.holding || "Holding",
          system_name: c.system_name || "RubroCRM",
          primary_color: c.primary_color || "#B5203A",
          language: c.language || "pt-BR",
        });
      }

      if (selectedClinic) {
        setCompanyForm({
          name: selectedClinic.name || "",
          cnpj: selectedClinic.settings?.cnpj || "",
          phone: selectedClinic.settings?.phone || "",
          email: selectedClinic.settings?.email || "",
          address: selectedClinic.settings?.address || "",
          specialty: selectedClinic.onboarding_data?.specialty || "",
        });
        const mods = selectedClinic.settings?.modules || {};
        setModuleStates(Object.fromEntries(moduleList.map(m => [m, mods[m] !== false])));
      }
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const showSaved = () => { setSaved(true); setTimeout(() => setSaved(false), 3000); };

  const saveHolding = async () => {
    try {
      await base44.entities.Holding.update(currentHolding.id, {
        name: holdingForm.name,
        customization: {
          patient_label: holdingForm.patient_label,
          tab_names: {
            lead: holdingForm.lead_label,
            crm: holdingForm.crm_label,
            reports: holdingForm.reports_label,
            company: holdingForm.company_label,
            holding: holdingForm.holding_label,
          },
          system_name: holdingForm.system_name,
          primary_color: holdingForm.primary_color,
          language: holdingForm.language,
        },
      });
      showSaved();
      reload();
    } catch (e) { console.error(e); }
  };

  const saveCompany = async () => {
    if (!selectedClinicId) return;
    try {
      await base44.entities.Organization.update(selectedClinicId, {
        name: companyForm.name,
        settings: {
          ...selectedClinic?.settings,
          cnpj: companyForm.cnpj,
          phone: companyForm.phone,
          email: companyForm.email,
          address: companyForm.address,
        },
        onboarding_data: { ...selectedClinic?.onboarding_data, specialty: companyForm.specialty },
      });
      showSaved();
      reload();
    } catch (e) { console.error(e); }
  };

  const saveModules = async () => {
    if (!selectedClinicId) return;
    try {
      const modSettings = Object.fromEntries(moduleList.map(m => [m, moduleStates[m]]));
      await base44.entities.Organization.update(selectedClinicId, {
        settings: { ...selectedClinic?.settings, modules: { ...(selectedClinic?.settings?.modules || {}), ...modSettings } }, // preserva as licenças do fluxo comercial
      });
      showSaved();
      reload();
    } catch (e) { console.error(e); }
  };

  const handleCreateCompany = async () => {
    if (!newCompany.name.trim() || !holdingId) return;
    try {
      const created = await base44.entities.Organization.create({
        name: newCompany.name,
        holding_id: holdingId,
        status: "onboarding",
        onboarding_data: { specialty: newCompany.specialty },
      });
      setOrgs(prev => [...prev, created]);
      setNewCompany({ name: "", specialty: "" });
      setNewCompanyOpen(false);
    } catch (e) { console.error(e); }
  };

  const handleSaveField = async () => {
    if (!newField.field_label.trim() || !holdingId) return;
    const fieldName = newField.field_name || newField.field_label.toLowerCase().replace(/\s+/g, "_");
    try {
      if (editField) {
        await base44.entities.CustomFieldDefinition.update(editField.id, {
          field_name: fieldName, field_label: newField.field_label, field_type: newField.field_type,
          options: newField.options, required: newField.required, show_on_card: newField.show_on_card,
        });
      } else {
        await base44.entities.CustomFieldDefinition.create({
          holding_id: holdingId, entity_type: newField.entity_type,
          field_name: fieldName, field_label: newField.field_label, field_type: newField.field_type,
          options: newField.options, required: newField.required, show_on_card: newField.show_on_card, order: 0,
        });
      }
      setFieldModalOpen(false);
      setEditField(null);
      setNewField({ field_name: "", field_label: "", field_type: "text", options: [], required: false, show_on_card: false, entity_type: "lead" });
      loadAll();
    } catch (e) { console.error(e); }
  };

  const handleDeleteFields = async () => {
    for (const id of selectedFields) {
      try { await base44.entities.CustomFieldDefinition.delete(id); } catch (e) { console.error(e); }
    }
    setSelectedFields([]);
    loadAll();
  };

  const openEditField = (field) => {
    setEditField(field);
    setNewField({
      field_name: field.field_name, field_label: field.field_label, field_type: field.field_type,
      options: field.options || [], required: field.required, show_on_card: field.show_on_card,
      entity_type: field.entity_type || "lead",
    });
    setFieldModalOpen(true);
  };

  const openNewField = () => {
    setEditField(null);
    setNewField({ field_name: "", field_label: "", field_type: "text", options: [], required: false, show_on_card: false, entity_type: "lead" });
    setFieldModalOpen(true);
  };

  if (loading) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>;
  }

  if (!holdingId) {
    return (
      <div className="p-6 space-y-6 max-w-[1200px] mx-auto">
        <div>
          <h1 className="text-2xl font-heading font-bold">Configurações</h1>
          <p className="text-muted-foreground text-sm">Personalize seu sistema e sua clínica</p>
        </div>
        <div className="p-8 rounded-xl border border-border bg-card text-center">
          <Building2 className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">Selecione uma clínica na barra lateral ou na página de Holdings para acessar as configurações.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 max-w-[1200px] mx-auto">
      <div>
        <h1 className="text-2xl font-heading font-bold">Configurações</h1>
        <p className="text-muted-foreground text-sm">Personalize seu sistema e sua clínica</p>
      </div>

      <div className="flex gap-1 p-1 rounded-lg bg-muted w-fit flex-wrap">
        {tabs.map(t => {
          const Icon = t.icon;
          return (
            <button key={t.id} onClick={() => setTab(t.id)} className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors", tab === t.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}>
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {saved && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">
          <Check className="w-4 h-4" />
          Alterações salvas com sucesso!
        </div>
      )}

      {tab === "holding" && (
        <div className="space-y-4">
          <div className="p-6 rounded-xl border border-border bg-card space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading font-semibold">Dados da Holding</h3>
              <span className="text-xs font-semibold px-2 py-1 rounded-full bg-primary/10 text-primary">Conta Master</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome da Holding</label>
                <input type="text" value={holdingForm.name} onChange={e => setHoldingForm({ ...holdingForm, name: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Usuário Master</label>
                <input type="text" value={user?.email || ""} disabled className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-muted outline-none" />
              </div>
            </div>
            <Button onClick={saveHolding}>Salvar alterações</Button>
          </div>

          <div className="p-6 rounded-xl border border-border bg-card space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading font-semibold">Empresas da Holding</h3>
              <Button size="sm" onClick={() => setNewCompanyOpen(true)}><Plus className="w-4 h-4 mr-1" />Nova Empresa</Button>
            </div>
            <div className="space-y-2">
              {orgs.map(o => (
                <div key={o.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                      <Building className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <p className="text-sm font-medium">{o.name}</p>
                      <p className="text-xs text-muted-foreground">{o.onboarding_data?.specialty || "Geral"}</p>
                    </div>
                  </div>
                  <span className={cn("text-xs font-semibold px-2 py-1 rounded-full", o.status === "active" ? "bg-emerald-50 text-emerald-600" : o.status === "suspended" ? "bg-rose-50 text-rose-600" : "bg-amber-50 text-amber-600")}>
                    {o.status === "active" ? "Ativa" : o.status === "suspended" ? "Suspensa" : "Onboarding"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "company" && (
        <div className="space-y-4">
          <div className="p-6 rounded-xl border border-border bg-card space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading font-semibold">Empresas Cadastradas</h3>
              <Button size="sm" onClick={() => setNewCompanyOpen(true)}><Plus className="w-4 h-4 mr-1" />Nova Empresa</Button>
            </div>
            <div className="space-y-2">
              {orgs.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">Nenhuma empresa cadastrada.</p>
              ) : orgs.map(o => (
                <div key={o.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                      <Building className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <p className="text-sm font-medium">{o.name}</p>
                      <p className="text-xs text-muted-foreground">{o.onboarding_data?.specialty || "Geral"}{o.settings?.cnpj ? ` • CNPJ: ${o.settings.cnpj}` : ""}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={cn("text-xs font-semibold px-2 py-1 rounded-full", o.status === "active" ? "bg-emerald-50 text-emerald-600" : o.status === "suspended" ? "bg-rose-50 text-rose-600" : "bg-amber-50 text-amber-600")}>
                      {o.status === "active" ? "Ativa" : o.status === "suspended" ? "Suspensa" : "Onboarding"}
                    </span>
                    <Button size="sm" variant="outline" onClick={() => setEditingOrg(o)}><Pencil className="w-3.5 h-3.5 mr-1" />Editar</Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "appearance" && (
        <div className="p-6 rounded-xl border border-border bg-card space-y-4">
          <h3 className="font-heading font-semibold">White Label & Nomenclatura</h3>
          <p className="text-xs text-muted-foreground">Customizado pela holding — reflete em todas as clínicas.</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome do Sistema (exibido)</label>
              <input type="text" value={holdingForm.system_name} onChange={e => setHoldingForm({ ...holdingForm, system_name: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Cor Primária</label>
              <div className="flex gap-2 mt-1">
                <input type="color" value={holdingForm.primary_color} onChange={e => setHoldingForm({ ...holdingForm, primary_color: e.target.value })} className="w-12 h-10 rounded-lg border border-border cursor-pointer" />
                <input type="text" value={holdingForm.primary_color} onChange={e => setHoldingForm({ ...holdingForm, primary_color: e.target.value })} className="flex-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Idioma do Sistema</label>
              <select value={holdingForm.language} onChange={e => setHoldingForm({ ...holdingForm, language: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                <option value="pt-BR">Português (Brasil)</option>
                <option value="en-US">English (US)</option>
                <option value="es-ES">Español (España)</option>
              </select>
              <p className="text-xs text-muted-foreground mt-1">Define o idioma do sistema para todas as clínicas desta holding.</p>
            </div>
            <div className="md:col-span-2"><p className="text-sm font-medium pt-2 border-t border-border">Nomenclatura personalizada</p></div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome do Paciente/Cliente</label>
              <input type="text" value={holdingForm.patient_label} onChange={e => setHoldingForm({ ...holdingForm, patient_label: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome do Lead</label>
              <input type="text" value={holdingForm.lead_label} onChange={e => setHoldingForm({ ...holdingForm, lead_label: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome da aba Vendas/CRM</label>
              <input type="text" value={holdingForm.crm_label} onChange={e => setHoldingForm({ ...holdingForm, crm_label: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome da aba Relatórios</label>
              <input type="text" value={holdingForm.reports_label} onChange={e => setHoldingForm({ ...holdingForm, reports_label: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome da Empresa (Clínica)</label>
              <input type="text" value={holdingForm.company_label} onChange={e => setHoldingForm({ ...holdingForm, company_label: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome da Holding</label>
              <input type="text" value={holdingForm.holding_label} onChange={e => setHoldingForm({ ...holdingForm, holding_label: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
            </div>
          </div>
          <Button onClick={saveHolding}>Salvar aparência</Button>
        </div>
      )}

      {tab === "modules" && (
        <div className="p-6 rounded-xl border border-border bg-card">
          <h3 className="font-heading font-semibold mb-4">Módulos Habilitados</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {moduleList.map(m => (
              <div key={m} className="flex items-center justify-between p-3 rounded-lg border border-border">
                <span className="text-sm font-medium">{m}</span>
                <Switch checked={moduleStates[m]} onCheckedChange={(checked) => setModuleStates(prev => ({ ...prev, [m]: checked }))} />
              </div>
            ))}
          </div>
          <div className="mt-4 pt-4 border-t border-border">
            <Button onClick={saveModules}>Salvar módulos</Button>
          </div>
        </div>
      )}

      {tab === "fields" && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-sm text-muted-foreground">Campos customizados por entidade (compartilhados entre leads e pacientes)</p>
            <Button size="sm" onClick={openNewField}><Plus className="w-4 h-4 mr-1" />Novo Campo</Button>
          </div>

          {selectedFields.length > 0 && (
            <div className="flex items-center justify-between p-3 rounded-lg bg-destructive/10 border border-destructive/20">
              <span className="text-sm font-medium">{selectedFields.length} campo(s) selecionado(s)</span>
              <Button variant="destructive" size="sm" onClick={handleDeleteFields}><Trash2 className="w-3.5 h-3.5 mr-1" />Excluir selecionados</Button>
            </div>
          )}

          {customFields.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-12">Nenhum campo personalizado criado.</p>
          ) : (
            <div className="rounded-xl border border-border bg-card overflow-hidden overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    <th className="px-4 py-3 w-10">
                      <Checkbox checked={selectedFields.length === customFields.length && customFields.length > 0} onCheckedChange={() => setSelectedFields(selectedFields.length === customFields.length ? [] : customFields.map(f => f.id))} />
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Entidade</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Campo</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tipo</th>
                    <th className="text-center px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Obrigatório</th>
                    <th className="text-center px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">No card</th>
                  </tr>
                </thead>
                <tbody>
                  {customFields.map(f => (
                    <tr key={f.id} className={cn("border-b border-border last:border-0 hover:bg-muted/30 cursor-pointer", selectedFields.includes(f.id) && "bg-primary/5")} onClick={() => openEditField(f)}>
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                        <Checkbox checked={selectedFields.includes(f.id)} onCheckedChange={() => setSelectedFields(prev => prev.includes(f.id) ? prev.filter(s => s !== f.id) : [...prev, f.id])} />
                      </td>
                      <td className="px-4 py-3 text-sm">{entityLabels[f.entity_type] || f.entity_type}</td>
                      <td className="px-4 py-3 text-sm font-medium">{f.field_label}</td>
                      <td className="px-4 py-3"><span className="text-xs font-semibold px-2 py-1 rounded bg-muted">{fieldTypeLabels[f.field_type] || f.field_type}</span></td>
                      <td className="px-4 py-3 text-center">{f.required ? <Check className="w-4 h-4 text-emerald-500 mx-auto" /> : <span className="text-muted-foreground/30">—</span>}</td>
                      <td className="px-4 py-3 text-center">{f.show_on_card ? <Check className="w-4 h-4 text-emerald-500 mx-auto" /> : <span className="text-muted-foreground/30">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Dialog open={fieldModalOpen} onOpenChange={setFieldModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editField ? "Editar Campo" : "Novo Campo"}</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Rótulo *</label>
              <input type="text" value={newField.field_label} onChange={e => setNewField({ ...newField, field_label: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Convênio" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Entidade</label>
              <select value={newField.entity_type} onChange={e => setNewField({ ...newField, entity_type: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                <option value="lead">Lead</option>
                <option value="patient">Paciente</option>
                <option value="prontuario">Prontuário</option>
                <option value="empresa">Empresa</option>
                <option value="consulta">Consulta</option>
                <option value="user">Usuário</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tipo</label>
              <select value={newField.field_type} onChange={e => setNewField({ ...newField, field_type: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                {Object.entries(fieldTypeLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            {(newField.field_type === "dropdown" || newField.field_type === "radio" || newField.field_type === "checkbox") && (
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Opções (uma por linha)</label>
                <textarea value={newField.options.join("\n")} onChange={e => setNewField({ ...newField, options: e.target.value.split("\n").filter(Boolean) })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none min-h-[60px]" placeholder="Opção 1&#10;Opção 2" />
              </div>
            )}
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-sm"><Switch checked={newField.required} onCheckedChange={v => setNewField({ ...newField, required: v })} /> Obrigatório</label>
              <label className="flex items-center gap-2 text-sm"><Switch checked={newField.show_on_card} onCheckedChange={v => setNewField({ ...newField, show_on_card: v })} /> Mostrar no card</label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFieldModalOpen(false)}>Cancelar</Button>
            <Button onClick={handleSaveField} disabled={!newField.field_label.trim()}>{editField ? "Salvar" : "Criar Campo"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={newCompanyOpen} onOpenChange={setNewCompanyOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Nova Empresa</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome da Empresa *</label>
              <input type="text" value={newCompany.name} onChange={e => setNewCompany({ ...newCompany, name: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Clínica Norte" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Especialidade</label>
              <input type="text" value={newCompany.specialty} onChange={e => setNewCompany({ ...newCompany, specialty: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Odontologia, Estética..." />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewCompanyOpen(false)}>Cancelar</Button>
            <Button onClick={handleCreateCompany} disabled={!newCompany.name.trim()}>Criar Empresa</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CompanyEditModal open={!!editingOrg} onClose={() => setEditingOrg(null)} org={editingOrg} onSaved={loadAll} />
    </div>
  );
}