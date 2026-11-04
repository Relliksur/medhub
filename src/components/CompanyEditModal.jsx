import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { base44 } from "@/api/base44Client";

export default function CompanyEditModal({ open, onClose, org, onSaved }) {
  const [form, setForm] = useState({ name: "", cnpj: "", phone: "", email: "", address: "", specialty: "", status: "onboarding" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (org) {
      setForm({
        name: org.name || "",
        cnpj: org.settings?.cnpj || "",
        phone: org.settings?.phone || "",
        email: org.settings?.email || "",
        address: org.settings?.address || "",
        specialty: org.onboarding_data?.specialty || "",
        status: org.status || "onboarding",
      });
    }
  }, [org]);

  const handleSave = async () => {
    if (!org || !form.name.trim()) return;
    setSaving(true);
    try {
      await base44.entities.Organization.update(org.id, {
        name: form.name,
        status: form.status,
        settings: {
          ...org.settings,
          cnpj: form.cnpj,
          phone: form.phone,
          email: form.email,
          address: form.address,
        },
        onboarding_data: { ...org.onboarding_data, specialty: form.specialty },
      });
      onSaved?.();
      onClose();
    } catch (e) { console.error(e); }
    finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Editar Empresa</DialogTitle></DialogHeader>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-2">
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome da Empresa *</label>
            <input type="text" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">CNPJ</label>
            <input type="text" value={form.cnpj} onChange={e => setForm({ ...form, cnpj: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Telefone</label>
            <input type="text" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">E-mail</label>
            <input type="text" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Endereço</label>
            <input type="text" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Especialidade</label>
            <input type="text" value={form.specialty} onChange={e => setForm({ ...form, specialty: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Estado do Onboarding</label>
            <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
              <option value="onboarding">Em Onboarding</option>
              <option value="active">Ativa</option>
              <option value="suspended">Suspensa</option>
            </select>
            <p className="text-xs text-muted-foreground mt-1">Define o estágio da clínica no processo de implantação.</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSave} disabled={!form.name.trim() || saving}>Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}