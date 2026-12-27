import React, { useState, useEffect } from "react";
import { Plus, ChevronLeft, ChevronRight, Clock, Stethoscope, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";
import { useAuth } from "@/lib/AuthContext";
import { useSearchParams } from "react-router-dom";
import { useFlow } from "@/lib/FlowContext";
import { Empty, PageHeader, Segmented } from "@/components/shell/Page";
import AgendaTab from "@/components/prospect/AgendaTab";

const views = [
  { id: "day", label: "Dia" },
  { id: "week", label: "Semana" },
  { id: "month", label: "Mês" },
];

const weekDayNames = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const monthNames = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

const typeConfig = {
  consultation: { label: "Consulta", color: "bg-info" },
  follow_up: { label: "Retorno", color: "bg-success" },
  procedure: { label: "Procedimento", color: "bg-warning" },
  exam: { label: "Avaliação", color: "bg-info" },
  other: { label: "Outro", color: "bg-muted-foreground" },
};

const statusConfig = {
  scheduled: { label: "Agendada", color: "bg-info/10 text-info" },
  confirmed: { label: "Confirmada", color: "bg-success/10 text-success" },
  completed: { label: "Concluída", color: "bg-muted/60 text-foreground/80" },
  cancelled: { label: "Cancelada", color: "bg-destructive/10 text-destructive" },
  no_show: { label: "Faltou", color: "bg-warning/10 text-warning" },
};

const toISODate = (d) => d.toISOString().split("T")[0];

function ClinicSchedule() {
  const { selectedClinicId } = useClinic();
  const { user } = useAuth();
  const [view, setView] = useState("day");
  const [newOpen, setNewOpen] = useState(false);
  const [currentDate, setCurrentDate] = useState(new Date());
  const [appointments, setAppointments] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newAppt, setNewAppt] = useState({ patient_id: "", date: toISODate(new Date()), time: "09:00", type: "consultation", duration: 60, notes: "" });

  useEffect(() => {
    if (selectedClinicId) loadData();
  }, [selectedClinicId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [appts, contactList] = await Promise.all([
        base44.entities.Appointment.filter({ clinic_id: selectedClinicId }),
        base44.entities.Contact.filter({ clinic_id: selectedClinicId, type: "patient" }),
      ]);
      setAppointments(appts);
      setContacts(contactList);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const navigate = (delta) => {
    const d = new Date(currentDate);
    if (view === "day") d.setDate(d.getDate() + delta);
    else if (view === "week") d.setDate(d.getDate() + delta * 7);
    else d.setMonth(d.getMonth() + delta);
    setCurrentDate(d);
  };

  const goToday = () => setCurrentDate(new Date());

  const formatDateHeader = () => {
    if (view === "day") return `${currentDate.getDate()} de ${monthNames[currentDate.getMonth()]}, ${currentDate.getFullYear()}`;
    if (view === "week") {
      const start = new Date(currentDate);
      start.setDate(start.getDate() - start.getDay());
      const end = new Date(start);
      end.setDate(end.getDate() + 6);
      return `${start.getDate()}/${start.getMonth() + 1} – ${end.getDate()}/${end.getMonth() + 1}`;
    }
    return `${monthNames[currentDate.getMonth()]} ${currentDate.getFullYear()}`;
  };

  const dayAppointments = appointments
    .filter(a => a.date === toISODate(currentDate) && a.status !== "cancelled")
    .sort((a, b) => (a.start_time || "").localeCompare(b.start_time || ""));

  const getWeekAppointments = (dayOffset) => {
    const start = new Date(currentDate);
    start.setDate(start.getDate() - start.getDay() + dayOffset);
    return appointments.filter(a => a.date === toISODate(start) && a.status !== "cancelled");
  };

  const getMonthAppointments = (day) => {
    return appointments.filter(a => {
      const d = new Date(a.date);
      return d.getMonth() === currentDate.getMonth() && d.getDate() === day && a.status !== "cancelled";
    });
  };

  const handleCreate = async () => {
    if (!newAppt.patient_id || !newAppt.date || !newAppt.time) return;
    const patient = contacts.find(c => c.id === newAppt.patient_id);
    try {
      const created = await base44.entities.Appointment.create({
        clinic_id: selectedClinicId,
        patient_id: newAppt.patient_id,
        patient_name: patient?.name || "",
        doctor_id: user.id,
        doctor_name: user.full_name || user.email,
        date: newAppt.date,
        start_time: newAppt.time,
        duration: Number(newAppt.duration),
        type: newAppt.type,
        status: "scheduled",
        notes: newAppt.notes,
      });
      setAppointments(prev => [...prev, created]);
      setNewAppt({ patient_id: "", date: toISODate(new Date()), time: "09:00", type: "consultation", duration: 60, notes: "" });
      setNewOpen(false);
    } catch (e) { console.error(e); }
  };

  const updateStatus = async (id, status) => {
    setAppointments(prev => prev.map(a => a.id === id ? { ...a, status } : a));
    try { await base44.entities.Appointment.update(id, { status }); }
    catch (e) { console.error(e); loadData(); }
  };

  if (loading) {
    return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)} className="p-2 rounded-lg hover:bg-muted"><ChevronLeft className="w-4 h-4" /></button>
          <span className="text-sm font-medium min-w-[180px] text-center">{formatDateHeader()}</span>
          <button onClick={() => navigate(1)} className="p-2 rounded-lg hover:bg-muted"><ChevronRight className="w-4 h-4" /></button>
          <Button variant="outline" size="sm" onClick={goToday}>Hoje</Button>
        </div>
        <div className="flex gap-1 p-1 rounded-lg bg-muted">
          {views.map(v => (
            <button key={v.id} onClick={() => setView(v.id)} className={cn("px-3 py-1.5 rounded-md text-sm font-medium transition-colors", view === v.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}>{v.label}</button>
          ))}
        </div>
        <Button onClick={() => setNewOpen(true)}><Plus className="w-4 h-4 mr-1" />Nova consulta</Button>
      </div>

      {view === "day" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 rounded-xl border border-border bg-card p-4">
            <h3 className="font-heading font-semibold mb-4">Horários</h3>
            {dayAppointments.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-12">Nenhum agendamento para este dia.</p>
            ) : (
              <div className="space-y-2">
                {dayAppointments.map(a => {
                  const tc = typeConfig[a.type] || typeConfig.other;
                  const sc = statusConfig[a.status] || statusConfig.scheduled;
                  return (
                    <div key={a.id} className="flex items-center gap-3 p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors">
                      <div className={cn("w-1 h-12 rounded-full", tc.color)} />
                      <div className="text-sm font-medium w-16">{a.start_time}</div>
                      <div className="flex-1">
                        <p className="text-sm font-medium">{a.patient_name}</p>
                        <p className="text-xs text-muted-foreground flex items-center gap-2">
                          <Stethoscope className="w-3 h-3" />{tc.label}
                          <Clock className="w-3 h-3 ml-2" />{a.duration}min
                        </p>
                      </div>
                      <select value={a.status} onChange={e => updateStatus(a.id, e.target.value)} className={cn("text-xs font-semibold px-2 py-1 rounded-full border-0 cursor-pointer outline-none", sc.color)}>
                        {Object.entries(statusConfig).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <h3 className="font-heading font-semibold mb-4">Resumo do Dia</h3>
            <div className="space-y-3">
              <div className="flex justify-between"><span className="text-sm text-muted-foreground">Total</span><span className="text-sm font-medium">{dayAppointments.length}</span></div>
              {Object.entries(typeConfig).map(([k, v]) => {
                const count = dayAppointments.filter(a => a.type === k).length;
                if (count === 0) return null;
                return <div key={k} className="flex justify-between"><span className="text-sm text-muted-foreground">{v.label}</span><span className="text-sm font-medium">{count}</span></div>;
              })}
              {dayAppointments.length > 0 && (
                <div className="pt-3 border-t border-border">
                  <p className="text-xs text-muted-foreground mb-2">Próximo</p>
                  <div className="p-3 rounded-lg bg-primary/5 border border-primary/20">
                    <p className="text-sm font-medium">{dayAppointments[0].start_time} — {dayAppointments[0].patient_name}</p>
                    <p className="text-xs text-muted-foreground">{typeConfig[dayAppointments[0].type]?.label}</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {view === "week" && (
        <div className="rounded-xl border border-border bg-card overflow-hidden overflow-x-auto">
          <div className="grid grid-cols-7 min-w-[700px]">
            {weekDayNames.map(d => <div key={d} className="text-center py-3 text-sm font-medium border-b border-border bg-muted/50">{d}</div>)}
            {Array.from({ length: 7 }, (_, i) => {
              const dayAppts = getWeekAppointments(i);
              const start = new Date(currentDate);
              start.setDate(start.getDate() - start.getDay() + i);
              return (
                <div key={i} className="min-h-[200px] p-2 border-r border-border last:border-0 space-y-1">
                  <p className="text-xs text-muted-foreground mb-1">{start.getDate()}/{start.getMonth() + 1}</p>
                  {dayAppts.map(a => {
                    const tc = typeConfig[a.type] || typeConfig.other;
                    return <div key={a.id} className={cn("p-1.5 rounded text-xs text-background truncate", tc.color)}>{a.start_time} {a.patient_name?.split(" ")[0]}</div>;
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {view === "month" && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="grid grid-cols-7">
            {weekDayNames.map(d => <div key={d} className="text-center py-3 text-sm font-medium border-b border-border bg-muted/50">{d}</div>)}
            {(() => {
              const year = currentDate.getFullYear();
              const month = currentDate.getMonth();
              const firstDay = new Date(year, month, 1).getDay();
              const daysInMonth = new Date(year, month + 1, 0).getDate();
              const cells = [];
              for (let i = 0; i < firstDay; i++) cells.push(null);
              for (let d = 1; d <= daysInMonth; d++) cells.push(d);
              const todayISO = toISODate(new Date());
              return cells.map((d, i) => (
                <div key={i} className={cn("min-h-[80px] p-2 border-r border-b border-border text-sm", d === currentDate.getDate() && currentDate.getMonth() === new Date().getMonth() && "bg-primary/5", !d && "bg-muted/20")}>
                  {d && (
                    <>
                      <span className={cn(d === new Date().getDate() && month === new Date().getMonth() && year === new Date().getFullYear() ? "text-primary font-bold" : "")}>{d}</span>
                      {getMonthAppointments(d).length > 0 && <div className="mt-1 w-1.5 h-1.5 rounded-full bg-primary" />}
                    </>
                  )}
                </div>
              ));
            })()}
          </div>
        </div>
      )}

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Novo Agendamento</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Paciente *</label>
              <select value={newAppt.patient_id} onChange={e => setNewAppt({ ...newAppt, patient_id: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                <option value="">Selecione...</option>
                {contacts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {contacts.length === 0 && <p className="text-xs text-muted-foreground mt-1">Nenhum paciente cadastrado. Cadastre pacientes na aba Pacientes.</p>}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Data *</label>
                <input type="date" value={newAppt.date} onChange={e => setNewAppt({ ...newAppt, date: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Hora *</label>
                <input type="time" value={newAppt.time} onChange={e => setNewAppt({ ...newAppt, time: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tipo</label>
                <select value={newAppt.type} onChange={e => setNewAppt({ ...newAppt, type: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                  {Object.entries(typeConfig).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Duração</label>
                <select value={newAppt.duration} onChange={e => setNewAppt({ ...newAppt, duration: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                  <option value={30}>30 min</option><option value={45}>45 min</option><option value={60}>60 min</option><option value={90}>90 min</option>
                </select>
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Observações</label>
              <textarea value={newAppt.notes} onChange={e => setNewAppt({ ...newAppt, notes: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none min-h-[60px]" placeholder="Notas sobre a consulta..." />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewOpen(false)}>Cancelar</Button>
            <Button onClick={handleCreate} disabled={!newAppt.patient_id}>Agendar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
/** Agenda comercial (reuniões, ligações, bloqueios) e agenda de consultas no mesmo lugar. */
export default function Schedule() {
  const { clinicId, scopeIds, cfg, leads, openLead } = useFlow();
  const [params, setParams] = useSearchParams();
  const tab = params.get("ver") === "consultas" ? "consultas" : "comercial";
  if (!clinicId) return <div className="page"><Empty title="Escolha uma empresa para ver a agenda." /></div>;
  return (
    <div className="page space-y-6">
      <PageHeader title="Agenda">
        <Segmented label="Agenda" value={tab} onChange={(k) => setParams(k === "comercial" ? {} : { ver: k }, { replace: true })} options={[["comercial", "Reuniões e ligações"], ["consultas", "Consultas"]]} />
      </PageHeader>
      {tab === "comercial" ? <AgendaTab clinicId={clinicId} scopeIds={scopeIds} cfg={cfg} leads={leads || []} onOpenLead={openLead} /> : <ClinicSchedule />}
    </div>
  );
}
