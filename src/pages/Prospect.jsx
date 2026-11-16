import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Target } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { base44 } from '@/api/base44Client';
import { useClinic } from '@/lib/ClinicContext';
import { ACCOUNTS } from '@/lib/prospect';
import TodayTab from '@/components/prospect/TodayTab';
import FunnelTab from '@/components/prospect/FunnelTab';
import MetricsTab from '@/components/prospect/MetricsTab';
import AnchorsTab from '@/components/prospect/AnchorsTab';
import LeadSheet from '@/components/prospect/LeadSheet';

// Só o que a lista precisa (a ficha completa é lida ao abrir): economiza leitura e tráfego.
const LIST_FIELDS = ['clinic_id', 'handle', 'name', 'full_name', 'specialty', 'city', 'phase', 'accounts', 'dm_title', 'last_interaction', 'last_out_date', 'last_in_date', 'last_speaker', 'next_date', 'whatsapp', 'sdr_phone', 'ex_student', 'mentee_note', 'touch_count', 'created_date'];

export default function Prospect() {
  const { selectedClinicId, selectedClinic } = useClinic();
  const [leads, setLeads] = useState(null);
  const [anchors, setAnchors] = useState([]);
  const [mentees, setMentees] = useState([]);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [account, setAccount] = useState('');
  const timer = useRef(null);

  const load = useCallback(async () => {
    if (!selectedClinicId) return;
    try {
      const [l, a, m] = await Promise.all([
        base44.entities.ProspectLead.filter({ clinic_id: selectedClinicId }, '-updated_date', 5000, 0, LIST_FIELDS),
        base44.entities.ProspectAnchor.filter({ clinic_id: selectedClinicId }, 'source', 500),
        base44.entities.ProspectMentee.filter({ clinic_id: selectedClinicId }, 'name', 500),
      ]);
      setLeads(l); setAnchors(a); setMentees(m); setError('');
    } catch (e) { setError(e.response?.data?.message || e.message); }
  }, [selectedClinicId]);

  useEffect(() => { setLeads(null); load(); }, [load]);
  // outro usuário mexeu num lead → recarrega (com pausa para juntar várias mudanças)
  useEffect(() => {
    if (!selectedClinicId) return undefined;
    const off = base44.entities.ProspectLead.subscribe(() => { clearTimeout(timer.current); timer.current = setTimeout(load, 1500); });
    return () => { off(); clearTimeout(timer.current); };
  }, [selectedClinicId, load]);

  const menteeHandles = useMemo(() => new Set(mentees.map((m) => String(m.instagram || '').toLowerCase().replace(/^@/, '')).filter(Boolean)), [mentees]);
  const accountCount = /bonevie/i.test(selectedClinic?.name || '') ? 1 : 2;

  if (!selectedClinicId) {
    return <div className="p-8 text-center text-slate-500"><Target className="mx-auto mb-2 h-8 w-8 text-slate-300" />Selecione uma unidade (Empresas → clínica) para abrir a Prospecção.</div>;
  }
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 p-4 md:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Prospecção · {selectedClinic?.name}</h1>
          <p className="text-sm text-slate-500">Social Selling no Instagram: do primeiro contato até o médico passar o WhatsApp para o SDR.</p>
        </div>
        <select className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={account} onChange={(e) => setAccount(e.target.value)} aria-label="Conta do Instagram">
          <option value="">Todas as contas</option>
          {Object.entries(ACCOUNTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </header>
      {error && <p className="rounded-md bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {!leads && !error ? <Loader2 className="h-6 w-6 animate-spin text-slate-400" /> : leads && (
        <Tabs defaultValue="hoje">
          <TabsList>
            <TabsTrigger value="hoje">Hoje</TabsTrigger>
            <TabsTrigger value="funil">Funil e leads</TabsTrigger>
            <TabsTrigger value="metas">Metas e taxas</TabsTrigger>
            <TabsTrigger value="ancoras">Âncoras e mentorados</TabsTrigger>
          </TabsList>
          <TabsContent value="hoje"><TodayTab leads={leads} accountFilter={account} onOpen={setOpen} /></TabsContent>
          <TabsContent value="funil"><FunnelTab leads={leads} clinicId={selectedClinicId} accountFilter={account} onOpen={setOpen} onCreated={load} /></TabsContent>
          <TabsContent value="metas"><MetricsTab clinicId={selectedClinicId} accountFilter={account} accountCount={accountCount} /></TabsContent>
          <TabsContent value="ancoras"><AnchorsTab anchors={anchors} mentees={mentees} clinicId={selectedClinicId} onChanged={load} /></TabsContent>
        </Tabs>
      )}
      <LeadSheet lead={open} menteeHandles={menteeHandles} onClose={() => setOpen(null)} onChanged={load} />
    </div>
  );
}
