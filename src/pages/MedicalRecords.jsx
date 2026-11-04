import React, { useState, useEffect, useMemo } from "react";
import { Plus, Search, FileText, Clock, Stethoscope, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";
import { useAuth } from "@/lib/AuthContext";

const formatDate = (dateStr) => {
  if (!dateStr) return "—";
  try { return new Date(dateStr).toLocaleDateString("pt-BR"); } catch { return "—"; }
};

export default function MedicalRecords() {
  const { selectedClinicId } = useClinic();
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [records, setRecords] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [detailPatient, setDetailPatient] = useState(null);
  const [patientRecords, setPatientRecords] = useState([]);
  const [newOpen, setNewOpen] = useState(false);
  const [newRecord, setNewRecord] = useState({ patient_id: "", chief_complaint: "", history: "", diagnosis: "", treatment_plan: "", prescription: "", notes: "" });
  const [evolution, setEvolution] = useState("");

  useEffect(() => {
    if (selectedClinicId) loadData();
  }, [selectedClinicId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [recs, contactList] = await Promise.all([
        base44.entities.MedicalRecord.filter({ clinic_id: selectedClinicId }, "-date"),
        base44.entities.Contact.filter({ clinic_id: selectedClinicId, type: "patient" }),
      ]);
      setRecords(recs);
      setContacts(contactList);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const patientSummaries = useMemo(() => {
    const map = {};
    records.forEach(r => {
      if (!map[r.patient_id]) {
        map[r.patient_id] = {
          patient_id: r.patient_id,
          patient_name: r.patient_name,
          lastVisit: r.date,
          recordCount: 0,
          chief_complaint: r.chief_complaint,
        };
      }
      map[r.patient_id].recordCount++;
      if (new Date(r.date) > new Date(map[r.patient_id].lastVisit)) {
        map[r.patient_id].lastVisit = r.date;
        map[r.patient_id].chief_complaint = r.chief_complaint;
      }
    });
    return Object.values(map).filter(p => p.patient_name?.toLowerCase().includes(search.toLowerCase()));
  }, [records, search]);

  const openDetail = async (patient) => {
    setDetailPatient(patient);
    const recs = await base44.entities.MedicalRecord.filter({ clinic_id: selectedClinicId, patient_id: patient.patient_id }, "-date");
    setPatientRecords(recs);
  };

  const handleCreate = async () => {
    if (!newRecord.patient_id) return;
    const patient = contacts.find(c => c.id === newRecord.patient_id);
    try {
      const created = await base44.entities.MedicalRecord.create({
        clinic_id: selectedClinicId,
        patient_id: newRecord.patient_id,
        patient_name: patient?.name || "",
        doctor_id: user.id,
        doctor_name: user.full_name || user.email,
        date: new Date().toISOString().split("T")[0],
        chief_complaint: newRecord.chief_complaint,
        history: newRecord.history,
        diagnosis: newRecord.diagnosis,
        treatment_plan: newRecord.treatment_plan,
        prescription: newRecord.prescription,
        notes: newRecord.notes,
      });
      setRecords(prev => [created, ...prev]);
      setNewRecord({ patient_id: "", chief_complaint: "", history: "", diagnosis: "", treatment_plan: "", prescription: "", notes: "" });
      setNewOpen(false);
    } catch (e) { console.error(e); }
  };

  const handleSaveEvolution = async () => {
    if (!evolution.trim() || !detailPatient) return;
    try {
      const created = await base44.entities.MedicalRecord.create({
        clinic_id: selectedClinicId,
        patient_id: detailPatient.patient_id,
        patient_name: detailPatient.patient_name,
        doctor_id: user.id,
        doctor_name: user.full_name || user.email,
        date: new Date().toISOString().split("T")[0],
        chief_complaint: "Evolução",
        notes: evolution,
      });
      setPatientRecords(prev => [created, ...prev]);
      setRecords(prev => [created, ...prev]);
      setEvolution("");
    } catch (e) { console.error(e); }
  };

  if (loading) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="p-6 space-y-6 max-w-[1400px] mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-heading font-bold">Prontuário</h1>
          <p className="text-muted-foreground text-sm">Histórico médico e evolução dos pacientes</p>
        </div>
        <Button onClick={() => setNewOpen(true)}><Plus className="w-4 h-4 mr-1" />Novo Registro</Button>
      </div>

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input type="text" placeholder="Buscar paciente..." value={search} onChange={e => setSearch(e.target.value)} className="w-full pl-9 pr-4 py-2 text-sm bg-card rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
      </div>

      {patientSummaries.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>Nenhum registro encontrado.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {patientSummaries.map(p => (
            <div key={p.patient_id} className="p-4 rounded-xl border border-border bg-card hover:shadow-md transition-shadow cursor-pointer" onClick={() => openDetail(p)}>
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                    <FileText className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{p.patient_name}</p>
                    <p className="text-xs text-muted-foreground">{p.chief_complaint || "—"}</p>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-border">
                <span className="text-xs text-muted-foreground flex items-center gap-1"><Clock className="w-3 h-3" />{formatDate(p.lastVisit)}</span>
                <span className="text-xs text-muted-foreground">{p.recordCount} registro(s)</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {detailPatient && (
        <Dialog open={!!detailPatient} onOpenChange={() => setDetailPatient(null)}>
          <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Prontuário — {detailPatient.patient_name}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="p-3 rounded-lg bg-muted/50">
                  <p className="text-xs text-muted-foreground">Última visita</p>
                  <p className="text-sm font-medium">{formatDate(detailPatient.lastVisit)}</p>
                </div>
                <div className="p-3 rounded-lg bg-muted/50">
                  <p className="text-xs text-muted-foreground">Registros</p>
                  <p className="text-sm font-medium">{detailPatient.recordCount}</p>
                </div>
              </div>
              <div>
                <p className="text-sm font-medium mb-3">Linha do tempo</p>
                {patientRecords.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-4">Nenhum registro.</p>
                ) : (
                  <div className="space-y-3">
                    {patientRecords.map((r, i) => (
                      <div key={r.id || i} className="flex gap-3">
                        <div className="flex flex-col items-center">
                          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                            <Stethoscope className="w-4 h-4 text-primary" />
                          </div>
                          {i < patientRecords.length - 1 && <div className="w-px flex-1 bg-border mt-1" />}
                        </div>
                        <div className="pb-3 flex-1">
                          <p className="text-xs text-muted-foreground">{formatDate(r.date)} • {r.doctor_name || "—"}</p>
                          {r.chief_complaint && <p className="text-sm font-medium">{r.chief_complaint}</p>}
                          {r.diagnosis && <p className="text-sm text-muted-foreground">Diagnóstico: {r.diagnosis}</p>}
                          {r.treatment_plan && <p className="text-sm text-muted-foreground">Tratamento: {r.treatment_plan}</p>}
                          {r.prescription && <p className="text-sm text-muted-foreground">Prescrição: {r.prescription}</p>}
                          {r.notes && <p className="text-sm text-muted-foreground italic">{r.notes}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nova evolução</label>
                <textarea value={evolution} onChange={e => setEvolution(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none min-h-[80px]" placeholder="Adicionar nota de evolução..." />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDetailPatient(null)}>Fechar</Button>
              <Button onClick={handleSaveEvolution} disabled={!evolution.trim()}>Salvar evolução</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Novo Registro</DialogTitle></DialogHeader>
          <div className="space-y-3 py-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Paciente *</label>
              <select value={newRecord.patient_id} onChange={e => setNewRecord({ ...newRecord, patient_id: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                <option value="">Selecione...</option>
                {contacts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Queixa / Motivo</label>
              <input type="text" value={newRecord.chief_complaint} onChange={e => setNewRecord({ ...newRecord, chief_complaint: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Dor de dente, Check-up..." />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">História</label>
              <textarea value={newRecord.history} onChange={e => setNewRecord({ ...newRecord, history: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none min-h-[60px]" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Diagnóstico</label>
              <input type="text" value={newRecord.diagnosis} onChange={e => setNewRecord({ ...newRecord, diagnosis: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Plano de Tratamento</label>
              <textarea value={newRecord.treatment_plan} onChange={e => setNewRecord({ ...newRecord, treatment_plan: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none min-h-[60px]" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Prescrição</label>
              <input type="text" value={newRecord.prescription} onChange={e => setNewRecord({ ...newRecord, prescription: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Observações</label>
              <textarea value={newRecord.notes} onChange={e => setNewRecord({ ...newRecord, notes: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none min-h-[60px]" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewOpen(false)}>Cancelar</Button>
            <Button onClick={handleCreate} disabled={!newRecord.patient_id}>Salvar Registro</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}