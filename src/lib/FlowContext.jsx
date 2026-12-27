import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useClinic } from '@/lib/ClinicContext';
import { useProspectConfig } from '@/lib/useProspectConfig';
import { createPatch, licenseOf, movePatch, resolveModules } from '@/lib/flow';
import { today } from '@/lib/prospect';

// Só o que o quadro precisa (a ficha completa é lida ao abrir): economiza leitura do banco.
const LIST_FIELDS = ['clinic_id', 'handle', 'name', 'full_name', 'specialty', 'city', 'phase', 'accounts', 'dm_title', 'last_interaction', 'last_out_date', 'last_in_date', 'last_speaker',
  'next_date', 'whatsapp', 'sdr_phone', 'ex_student', 'mentee_note', 'touch_count', 'created_date', 'validated_at',
  'sdr_stage', 'sdr_origin', 'sdr_score', 'sdr_closer', 'sdr_product', 'sdr_next_date', 'sdr_next_action', 'sdr_last_speaker', 'sdr_last_speech_date', 'sdr_meeting_date', 'sdr_entry_date', 'sdr_form', 'sdr_extra'];

const FlowContext = createContext(null);
const errMsg = (e) => e?.response?.data?.message || e?.message || 'Erro inesperado';

/**
 * Dados do fluxo comercial. Carregado UMA vez por empresa e compartilhado pelas quatro telas
 * (Social, Atendimento, Vendas, Pós-vendas), para não reler milhares de fichas a cada troca de módulo.
 */
export function FlowProvider({ children }) {
  const { selectedClinicId, selectedClinic, isMaster, clinicRole, scopeIds, isHoldingView, clinicName, reload: reloadClinic } = useClinic();
  const [active, setActive] = useState(false); // só lê as fichas quando alguma tela realmente precisa delas
  const activate = useCallback(() => setActive(true), []);
  const [lead, setLead] = useState(null); // ficha aberta por cima de qualquer tela
  const scopeKey = scopeIds.join(',');
  const conf = useProspectConfig(selectedClinicId);
  const [leads, setLeads] = useState(null);
  const [mentees, setMentees] = useState(null);
  const [error, setError] = useState('');
  const timer = useRef(null);

  const load = useCallback(async () => {
    if (!active || !scopeKey) return;
    const clinic_id = { $in: scopeKey.split(',') };
    try {
      const [l, m] = await Promise.all([
        base44.entities.ProspectLead.filter({ clinic_id }, '-updated_date', 5000, 0, LIST_FIELDS),
        base44.entities.ProspectMentee.filter({ clinic_id }, 'name', 1000),
      ]);
      setLeads(l); setMentees(m); setError('');
    } catch (e) { setError(errMsg(e)); }
  }, [active, scopeKey]);

  useEffect(() => { setLeads(null); setMentees(null); load(); }, [load]);
  // outra pessoa mexeu numa ficha → recarrega (com pausa para juntar várias mudanças)
  useEffect(() => {
    if (!active || !scopeKey) return undefined;
    const again = () => { clearTimeout(timer.current); timer.current = setTimeout(load, 1500); };
    const offs = [base44.entities.ProspectLead.subscribe(again), base44.entities.ProspectMentee.subscribe(again)];
    return () => { offs.forEach((o) => o()); clearTimeout(timer.current); };
  }, [active, scopeKey, load]);

  // sem configuração gravada, as contas do Instagram são as que já aparecem nas fichas (nada de conta de outra empresa)
  const cfg = useMemo(() => {
    if (conf.row || !leads) return conf.cfg;
    const seen = [...new Set(leads.flatMap((l) => (Array.isArray(l.accounts) ? l.accounts : [])))].filter(Boolean).sort();
    return seen.length ? { ...conf.cfg, accounts: seen.map((key) => ({ key, label: `@${key}`, handle: key })) } : conf.cfg;
  }, [conf.row, conf.cfg, leads]);

  const lic = useMemo(() => licenseOf(selectedClinic), [selectedClinic]);
  const mods = useMemo(() => resolveModules(selectedClinic), [selectedClinic]);
  const canManage = isMaster || clinicRole === 'admin';
  const menteeHandles = useMemo(() => new Set((mentees || []).map((m) => String(m.instagram || '').toLowerCase().replace(/^@/, '')).filter(Boolean)), [mentees]);

  /** O que acontece se a ficha for solta nesta coluna (null = nada muda). */
  const plan = useCallback((item, colId) => movePatch(item.raw, item.module, colId, lic, undefined, item.kind, mods), [lic, mods]);

  /** Grava a mudança de etapa já na tela (o cartão não pula de volta) e confirma no servidor; se falhar, recarrega. */
  const move = useCallback(async (item, colId) => {
    const r = movePatch(item.raw, item.module, colId, lic, undefined, item.kind, mods);
    if (!r) return null;
    const isMentee = item.kind === 'mentee';
    const apply = (list) => list.map((x) => (x.id === item.id ? { ...x, ...r.patch } : x));
    if (isMentee) setMentees(apply); else setLeads(apply);
    try {
      if (isMentee) await base44.entities.ProspectMentee.update(item.id, r.patch);
      else await base44.entities.ProspectLead.update(item.id, r.patch);
      return r;
    } catch (e) { await load(); throw e; }
  }, [lic, mods, load]);

  /** Cria uma ficha já na coluna escolhida (colunas de ganho e laterais não aceitam). `data` = campos do formulário. */
  const create = useCallback(async (module, colId, data) => {
    const patch = createPatch(module, colId, lic, today(), mods);
    if (!patch) throw new Error('Não dá para criar fichas direto nesta coluna.');
    const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== '' && v != null));
    const row = await base44.entities.ProspectLead.create({ clinic_id: selectedClinicId, source_type: 'manual', ...clean, ...patch });
    await load();
    return row;
  }, [lic, mods, selectedClinicId, load]);

  /**
   * Grava a configuração do fluxo (nomes e etapas personalizadas) na empresa. `mutate` recebe uma cópia de settings.flow
   * e devolve a nova. Só administrador (o servidor também barra os demais).
   */
  const saveFlow = useCallback(async (mutate) => {
    const settings = selectedClinic?.settings || {};
    const flow = mutate(JSON.parse(JSON.stringify(settings.flow || {})));
    await base44.entities.Organization.update(selectedClinic.id, { settings: { ...settings, flow } });
    await reloadClinic();
  }, [selectedClinic, reloadClinic]);

  const value = useMemo(() => ({
    clinicId: selectedClinicId, clinic: selectedClinic, scopeIds, isHoldingView, clinicName, activate, lead, openLead: setLead, lic, mods, conf, cfg, leads, mentees, loading: !error && (leads === null || mentees === null), error,
    reload: load, plan, move, create, saveFlow, canManage, menteeHandles,
  }), [selectedClinicId, selectedClinic, scopeIds, isHoldingView, clinicName, activate, lead, lic, mods, conf, cfg, leads, mentees, error, load, plan, move, create, saveFlow, canManage, menteeHandles]);

  return <FlowContext.Provider value={value}>{children}</FlowContext.Provider>;
}

export const useFlow = () => {
  const v = useContext(FlowContext);
  if (!v) throw new Error('useFlow fora do FlowProvider');
  const { activate } = v;
  useEffect(() => { activate(); }, [activate]);
  return v;
};
/** Só para abrir a ficha de alguém: não dispara a leitura da lista inteira. */
export const useLeadHost = () => useContext(FlowContext);
export { errMsg };
