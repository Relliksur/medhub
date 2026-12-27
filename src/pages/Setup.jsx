import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight, Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { base44 } from '@/api/base44Client';
import { useClinic } from '@/lib/ClinicContext';
import { useProspectConfig } from '@/lib/useProspectConfig';
import { DEFAULT_TEMPLATES } from '@/lib/prospect-defaults';
import { KPIS, PHASE, SEQ } from '@/lib/prospect';
import { missingDefaults } from '@/lib/prospect-templates';
import { errMsg } from '@/lib/prospect-actions';
import { seedTemplates } from '@/components/prospect/templates/shared';
import VoipPanel from '@/components/setup/VoipPanel';
import ApiPanel from '@/components/setup/ApiPanel';

const sel = 'native-select';
const STEPS = [
  { id: 'empresa', nome: 'Empresa', desc: 'Quem é a empresa e com que voz as mensagens saem.' },
  { id: 'contas', nome: 'Contas do Instagram', desc: 'Os perfis que fazem a prospecção.' },
  { id: 'prospeccao', nome: 'Prospecção', desc: 'Metas diárias e prazos entre os toques.' },
  { id: 'sdr', nome: 'SDR', desc: 'Faixas de faturamento, quem conduz e cadência.' },
  { id: 'ligacoes', nome: 'Ligações e agendas', desc: 'Blocos de ligação, limites, respiros e agendas.' },
  { id: 'telefonia', nome: 'Telefonia (VOIP)', desc: 'Ligar pelo sistema e registrar sozinho.' },
  { id: 'mensagens', nome: 'Mensagens padrão', desc: 'Biblioteca de textos e roteiros.' },
  { id: 'integracoes', nome: 'Automações e APIs', desc: 'Registros automáticos e webhooks.' },
  { id: 'revisao', nome: 'Revisão', desc: 'Conferir e concluir.' },
];
const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const num = (v, d = 0) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : d; };
const stripMeta = (o, extra = []) => Object.fromEntries(Object.entries(o).filter(([k]) => !['id', 'created_date', 'updated_date', 'created_by', ...extra].includes(k)));
const slug = (s) => String(s || '').toLowerCase().replace(/^@/, '').replace(/[^a-z0-9._]/g, '');

function Field({ label, hint, children, className = '' }) {
  return <label className={`block text-xs text-muted-foreground ${className}`}>{label}{children}{hint && <span className="mt-0.5 block text-[11px] text-muted-foreground/70">{hint}</span>}</label>;
}

export default function Setup() {
  const { clinics, selectedClinicId, selectedClinic, selectClinic, holdingId, reload, isMaster, clinicRole } = useClinic();
  const conf = useProspectConfig(selectedClinicId);
  const [step, setStep] = useState(0);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (conf.row?.setup?.step) setStep(Math.min(conf.row.setup.step, STEPS.length - 1)); }, [conf.row?.id]);

  const run = async (fn, ok) => {
    setBusy(true); setErr(''); setMsg('');
    try { await fn(); if (ok) setMsg(ok); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  const go = (n) => { setStep(n); setMsg(''); setErr(''); };
  const saveStep = (patch, next) => run(async () => { await conf.save({ ...patch, setup: { ...(conf.row?.setup || {}), step: Math.max(next ?? step, conf.row?.setup?.step || 0), done: !!conf.row?.setup?.done } }); if (next !== undefined) go(next); }, next === undefined ? 'Salvo.' : '');

  if (!isMaster && clinicRole !== 'admin') {
    return <div className="p-8 text-center text-sm text-muted-foreground">Só administradores da empresa configuram a prospecção.</div>;
  }
  if (!selectedClinicId) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <h1 className="font-heading text-xl font-semibold text-foreground">Configuração da prospecção</h1>
        <p className="mt-2 text-sm text-foreground/80">Escolha a empresa para configurar{clinics.length === 0 ? ' (nenhuma criada ainda: crie a primeira abaixo)' : ''}.</p>
        <CompanyPicker clinics={clinics} selected="" onSelect={selectClinic} holdingId={holdingId} reload={reload} canCreate />
      </div>
    );
  }
  if (conf.loading) return <div className="p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground/70" /></div>;
  const cfg = conf.cfg;
  const s = STEPS[step];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 p-4 md:p-6">
      <header>
        <h1 className="font-heading text-xl font-semibold text-foreground">Configuração da prospecção · {selectedClinic?.name}</h1>
        <p className="text-sm text-muted-foreground">Cada empresa tem a sua configuração. Você pode voltar a qualquer passo; nada é enviado a ninguém aqui.</p>
      </header>
      <div className="grid gap-4 md:grid-cols-[220px_1fr]">
        <nav className="flex gap-1 overflow-x-auto md:flex-col" aria-label="Passos">
          {STEPS.map((x, i) => {
            const done = i < (conf.row?.setup?.step || 0) || (conf.row?.setup?.done && i < STEPS.length - 1);
            return (
              <button key={x.id} type="button" onClick={() => go(i)} className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${i === step ? 'bg-accent font-medium text-foreground' : 'text-foreground/80 hover:bg-muted'}`}>
                <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${i === step ? 'bg-white/20' : done ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'}`}>{done && i !== step ? <Check className="h-3 w-3" /> : i + 1}</span>{x.nome}
              </button>
            );
          })}
        </nav>
        <main className="rounded-xl border border-border bg-card p-4">
          <h2 className="text-base font-semibold text-foreground">{s.nome}</h2>
          <p className="mb-3 text-sm text-muted-foreground">{s.desc}</p>
          {err && <p className="mb-3 rounded-md bg-destructive/10 p-2 text-sm text-destructive">{err}</p>}
          {msg && <p className="mb-3 rounded-md bg-success/10 p-2 text-sm text-success">{msg}</p>}

          {s.id === 'empresa' && <StepCompany {...{ cfg, conf, busy, run, saveStep, clinics, selectedClinicId, selectClinic, holdingId, reload, canCreate: isMaster }} />}
          {s.id === 'contas' && <StepAccounts {...{ cfg, busy, saveStep }} />}
          {s.id === 'prospeccao' && <StepGoals {...{ cfg, busy, saveStep }} />}
          {s.id === 'sdr' && <StepSdr {...{ cfg, busy, saveStep }} />}
          {s.id === 'ligacoes' && <StepCalls {...{ cfg, busy, saveStep }} />}
          {s.id === 'telefonia' && <VoipPanel clinicId={selectedClinicId} />}
          {s.id === 'mensagens' && <StepMessages {...{ cfg, conf, clinicId: selectedClinicId, busy, run }} />}
          {s.id === 'integracoes' && <ApiPanel clinicId={selectedClinicId} cfg={cfg} save={conf.save} reload={conf.reload} />}
          {s.id === 'revisao' && <StepReview {...{ cfg, conf, busy, run, clinicId: selectedClinicId }} />}

          <div className="mt-5 flex justify-between border-t border-border pt-3">
            <Button variant="outline" disabled={step === 0} onClick={() => go(step - 1)}><ChevronLeft className="mr-1 h-4 w-4" />Anterior</Button>
            {step < STEPS.length - 1 && <Button variant="outline" onClick={() => go(step + 1)}>Pular<ChevronRight className="ml-1 h-4 w-4" /></Button>}
          </div>
        </main>
      </div>
    </div>
  );
}

// ---------- passo 1: empresa ----------
function CompanyPicker({ clinics, selected, onSelect, holdingId, reload, canCreate }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const create = async () => {
    if (!name.trim()) return;
    setBusy(true); setErr('');
    try {
      const org = await base44.entities.Organization.create({ name: name.trim(), holding_id: holdingId, status: 'active' });
      setName(''); await reload(); setTimeout(() => onSelect(org.id), 400);
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <div className="mt-3 flex flex-col gap-3">
      {clinics.length > 0 && <Field label="Empresa"><select className={sel} value={selected} onChange={(e) => onSelect(e.target.value)}><option value="">Escolher…</option>{clinics.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
      {canCreate && holdingId && (
        <div className="flex items-end gap-2"><Field label="Nova empresa" className="flex-1"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome da empresa ou clínica" /></Field><Button disabled={busy || !name.trim()} onClick={create}><Plus className="mr-1 h-4 w-4" />Criar</Button></div>
      )}
      {err && <p className="text-sm text-destructive">{err}</p>}
    </div>
  );
}

function StepCompany({ cfg, conf, busy, run, saveStep, clinics, selectedClinicId, selectClinic, holdingId, reload, canCreate }) {
  const [c, setC] = useState(cfg.company);
  const [from, setFrom] = useState('');
  const others = clinics.filter((x) => x.id !== selectedClinicId);
  const clone = () => run(async () => {
    const [cr, tr] = await Promise.all([
      base44.entities.ProspectConfig.filter({ clinic_id: from }, undefined, 1),
      base44.entities.ProspectTemplate.filter({ clinic_id: from }, 'position', 500),
    ]);
    const src = cr[0];
    if (!src && tr.length === 0) throw new Error('A empresa escolhida ainda não tem configuração nem mensagens.');
    if (src) {
      const rest = stripMeta(src, ['clinic_id', 'integrations']); // webhooks e telefonia não são copiados
      await conf.save({ ...rest, integrations: { log_whatsapp_replies: src.integrations?.log_whatsapp_replies, webhooks: [] }, setup: { step: 1, done: false } });
    }
    const have = new Set(conf.saved.map((t) => t.code));
    const items = tr.filter((t) => !t.code || !have.has(t.code)).map((t) => ({ ...stripMeta(t), clinic_id: selectedClinicId }));
    if (items.length) await base44.entities.ProspectTemplate.bulkCreate(items);
    await conf.reload();
  }, 'Configuração e mensagens copiadas. Revise os passos seguintes (contas, nomes, vozes).');

  return (
    <div className="flex flex-col gap-4">
      <CompanyPicker clinics={clinics} selected={selectedClinicId} onSelect={selectClinic} holdingId={holdingId} reload={reload} canCreate={canCreate} />
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Nome de exibição"><Input value={c.display_name || ''} onChange={(e) => setC({ ...c, display_name: e.target.value })} placeholder="Como a empresa aparece nas mensagens" /></Field>
        <Field label="Fuso horário"><select className={sel} value={c.timezone} onChange={(e) => setC({ ...c, timezone: e.target.value })}><option value="America/Sao_Paulo">Brasília</option><option value="America/Manaus">Manaus</option><option value="America/Cuiaba">Cuiabá</option><option value="America/Rio_Branco">Rio Branco</option><option value="America/Noronha">Fernando de Noronha</option></select></Field>
        <Field label="Voz do SDR (assina as mensagens do WhatsApp)" hint="Ex.: Rubens, da equipe do Dr. Adriano Scaff"><Input value={c.voice || ''} onChange={(e) => setC({ ...c, voice: e.target.value })} /></Field>
        <Field label="Voz do Instagram (primeira pessoa)" hint="Quem “fala” nas mensagens do Instagram"><Input value={c.persona || ''} onChange={(e) => setC({ ...c, persona: e.target.value })} /></Field>
      </div>
      <div><Button disabled={busy} onClick={() => saveStep({ company: c }, 1)}>Salvar e continuar</Button></div>
      {others.length > 0 && (
        <div className="rounded-lg border border-dashed border-border p-3">
          <p className="text-sm font-medium text-foreground">Começar copiando de outra empresa</p>
          <p className="text-xs text-muted-foreground">Copia contas, metas, SDR, ligações e todas as mensagens (não copia telefonia nem webhooks). Depois você ajusta os nomes.</p>
          <div className="mt-2 flex gap-2"><select className={sel} value={from} onChange={(e) => setFrom(e.target.value)}><option value="">Escolher empresa…</option>{others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select><Button variant="outline" disabled={busy || !from} onClick={() => window.confirm('Copiar a configuração e as mensagens desta empresa para a atual? O que já existe aqui será sobrescrito nos blocos copiados.') && clone()}>Copiar</Button></div>
        </div>
      )}
    </div>
  );
}

// ---------- passo 2: contas ----------
function StepAccounts({ cfg, busy, saveStep }) {
  const [list, setList] = useState(cfg.accounts);
  const [err, setErr] = useState('');
  const set = (i, v) => setList((l) => l.map((a, n) => (n === i ? { ...a, handle: slug(v), key: slug(v), label: v ? `@${slug(v)}` : '' } : a)));
  const save = () => {
    const clean = list.filter((a) => a.handle);
    if (!clean.length) return setErr('Informe ao menos uma conta.');
    if (new Set(clean.map((a) => a.key)).size !== clean.length) return setErr('Há contas repetidas.');
    setErr(''); saveStep({ accounts: clean }, 2);
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">Escreva o @ sem o arroba. A meta diária vale por conta: com 2 contas, a meta de ativações é 2×. Contas já usadas em leads antigos devem manter o mesmo nome.</p>
      {list.map((a, i) => (
        <div key={i} className="flex items-center gap-2"><span className="text-muted-foreground/70">@</span><Input value={a.handle} onChange={(e) => set(i, e.target.value)} placeholder="dr_exemplo" /><button type="button" aria-label="Remover" className="text-muted-foreground/70 hover:text-destructive" onClick={() => setList((l) => l.filter((_, n) => n !== i))}><Trash2 className="h-4 w-4" /></button></div>
      ))}
      <Button variant="outline" className="self-start" onClick={() => setList((l) => [...l, { key: '', label: '', handle: '' }])}><Plus className="mr-1 h-4 w-4" />Conta</Button>
      {err && <p className="text-sm text-destructive">{err}</p>}
      <div><Button disabled={busy} onClick={save}>Salvar e continuar</Button></div>
    </div>
  );
}

// ---------- passo 3: metas e sequência ----------
function StepGoals({ cfg, busy, saveStep }) {
  const [g, setG] = useState(cfg.goals);
  const [days, setDays] = useState(cfg.sequence.days);
  const [fi, setFi] = useState(cfg.sequence.follow_infinito_days);
  const setGoal = (k, f, v) => setG((o) => ({ ...o, [k]: { ...o[k], [f]: v } }));
  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-sm"><thead className="text-left text-[11px] uppercase tracking-wide text-muted-foreground"><tr><th className="py-1">Etapa (por conta, por dia)</th><th className="w-24 py-1">Meta</th><th className="w-28 py-1">Taxa ideal (%)</th></tr></thead>
        <tbody>{KPIS.map((k) => <tr key={k.key} className="border-t border-border"><td className="py-1.5 text-foreground">{k.nome}</td>
          <td><Input className="h-8" inputMode="numeric" value={g[k.key]?.meta ?? ''} onChange={(e) => setGoal(k.key, 'meta', num(e.target.value))} /></td>
          <td>{k.key === 'ativ' ? <span className="text-xs text-muted-foreground/70">—</span> : <Input className="h-8" inputMode="decimal" value={g[k.key]?.ideal != null ? Math.round(g[k.key].ideal * 100) : ''} onChange={(e) => setGoal(k.key, 'ideal', num(e.target.value) / 100)} />}</td></tr>)}</tbody></table></div>
      <div>
        <h3 className="text-sm font-semibold text-foreground">Dias entre os toques (contados da última mensagem nossa)</h3>
        <div className="mt-2 grid gap-2 md:grid-cols-2">{Object.keys(SEQ).map((p) => <Field key={p} label={`Depois de “${PHASE[p].nome}” → ${SEQ[p].acao}`}><Input className="h-8" inputMode="numeric" value={days[p] ?? ''} onChange={(e) => setDays((o) => ({ ...o, [p]: num(e.target.value, 1) }))} /></Field>)}</div>
        <Field className="mt-2 max-w-xs" label="Follow-up infinito volta a cada (dias)"><Input className="h-8" inputMode="numeric" value={fi} onChange={(e) => setFi(num(e.target.value, 30))} /></Field>
      </div>
      <div><Button disabled={busy} onClick={() => saveStep({ goals: g, sequence: { days, follow_infinito_days: fi } }, 3)}>Salvar e continuar</Button></div>
    </div>
  );
}

// ---------- passo 4: SDR ----------
function StepSdr({ cfg, busy, saveStep }) {
  const [sdr, setSdr] = useState(cfg.sdr);
  const [closers, setClosers] = useState((cfg.sdr.closers || []).join(', '));
  const setBand = (i, patch) => setSdr((o) => ({ ...o, bands: o.bands.map((b, n) => (n === i ? { ...b, ...patch } : b)) }));
  return (
    <div className="flex flex-col gap-4">
      <label className="flex items-center gap-2 text-sm text-foreground/80"><Switch checked={sdr.enabled !== false} onCheckedChange={(v) => setSdr({ ...sdr, enabled: v })} />Usar a área SDR (WhatsApp) nesta empresa</label>
      <div>
        <h3 className="text-sm font-semibold text-foreground">Faixas de faturamento mensal (em R$ mil)</h3>
        <p className="text-xs text-muted-foreground">Define o MQL e quem conduz a consultoria. Deixe “até” vazio na última faixa.</p>
        <div className="mt-2 flex flex-col gap-2">{sdr.bands.map((b, i) => (
          <div key={b.id} className="grid items-end gap-2 rounded-lg border border-border p-2 md:grid-cols-[1.5fr_90px_90px_1fr_auto]">
            <Field label="Nome"><Input className="h-8" value={b.label} onChange={(e) => setBand(i, { label: e.target.value })} /></Field>
            <Field label="De"><Input className="h-8" inputMode="numeric" value={b.min} onChange={(e) => setBand(i, { min: num(e.target.value) })} /></Field>
            <Field label="Até"><Input className="h-8" inputMode="numeric" value={b.max ?? ''} onChange={(e) => setBand(i, { max: e.target.value === '' ? null : num(e.target.value) })} /></Field>
            <Field label="Quem conduz"><Input className="h-8" value={b.closer || ''} onChange={(e) => setBand(i, { closer: e.target.value })} /></Field>
            <div className="flex gap-3 pb-1 text-xs text-foreground/80"><label className="flex items-center gap-1"><input type="checkbox" checked={!!b.mql} onChange={(e) => setBand(i, { mql: e.target.checked })} />MQL</label><label className="flex items-center gap-1"><input type="checkbox" checked={!!b.usable} onChange={(e) => setBand(i, { usable: e.target.checked })} />Aproveitável</label></div>
          </div>))}</div>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Quem pode conduzir (separe por vírgula)"><Input value={closers} onChange={(e) => setClosers(e.target.value)} /></Field>
        <Field label="Toques da cadência"><Input inputMode="numeric" value={sdr.cadence_touches} onChange={(e) => setSdr({ ...sdr, cadence_touches: num(e.target.value, 12) })} /></Field>
        <Field label="Duração da cadência (dias)"><Input inputMode="numeric" value={sdr.cadence_days} onChange={(e) => setSdr({ ...sdr, cadence_days: num(e.target.value, 14) })} /></Field>
        <Field label="Comparecimento esperado: de (%)"><Input inputMode="numeric" value={Math.round((sdr.attendance_goal?.[0] ?? 0.5) * 100)} onChange={(e) => setSdr({ ...sdr, attendance_goal: [num(e.target.value) / 100, sdr.attendance_goal?.[1] ?? 0.7] })} /></Field>
        <Field label="até (%)"><Input inputMode="numeric" value={Math.round((sdr.attendance_goal?.[1] ?? 0.7) * 100)} onChange={(e) => setSdr({ ...sdr, attendance_goal: [sdr.attendance_goal?.[0] ?? 0.5, num(e.target.value) / 100] })} /></Field>
      </div>
      <div><Button disabled={busy} onClick={() => saveStep({ sdr: { ...sdr, closers: closers.split(',').map((x) => x.trim()).filter(Boolean) } }, 4)}>Salvar e continuar</Button></div>
    </div>
  );
}

// ---------- passo 5: ligações e agendas ----------
function StepCalls({ cfg, busy, saveStep }) {
  const [c, setC] = useState(cfg.calls);
  const [rest, setRest] = useState(cfg.calls.rest_days.join(' · '));
  const [owners, setOwners] = useState(cfg.agenda.owners);
  const setBlock = (i, patch) => setC((o) => ({ ...o, blocks: o.blocks.map((b, n) => (n === i ? { ...b, ...patch } : b)) }));
  const toggleDay = (d) => setC((o) => ({ ...o, business_days: o.business_days.includes(d) ? o.business_days.filter((x) => x !== d) : [...o.business_days, d].sort() }));
  const [err, setErr] = useState('');
  const save = () => {
    const r = rest.split(/[^\d]+/).filter(Boolean).map(Number).filter((n) => n > 0);
    if (!r.length) return setErr('Informe os respiros em dias (ex.: 1 1 1 2 3 5).');
    if (!c.blocks.length || c.blocks.some((b) => !b.id || !/^\d{1,2}:\d{2}$/.test(b.time))) return setErr('Cada bloco precisa de um nome e um horário (HH:MM).');
    if (!c.business_days.length) return setErr('Escolha ao menos um dia útil.');
    setErr(''); saveStep({ calls: { ...c, rest_days: r }, agenda: { owners: owners.filter((o) => o.key && o.label) } }, 5);
  };
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="text-sm font-semibold text-foreground">Blocos de ligação</h3>
        <div className="mt-2 flex flex-col gap-2">{c.blocks.map((b, i) => (
          <div key={i} className="flex items-end gap-2"><Field label="Nome" className="w-24"><Input className="h-8" value={b.id} onChange={(e) => setBlock(i, { id: e.target.value.replace(/\s/g, ''), label: b.label })} /></Field><Field label="Horário" className="w-28"><Input className="h-8" type="time" value={b.time} onChange={(e) => setBlock(i, { time: e.target.value })} /></Field><Field label="Descrição" className="flex-1"><Input className="h-8" value={b.label} onChange={(e) => setBlock(i, { label: e.target.value })} /></Field>
            <button type="button" aria-label="Remover bloco" className="pb-2 text-muted-foreground/70 hover:text-destructive" onClick={() => setC((o) => ({ ...o, blocks: o.blocks.filter((_, n) => n !== i) }))}><Trash2 className="h-4 w-4" /></button></div>))}
          <Button size="sm" variant="outline" className="self-start" onClick={() => setC((o) => ({ ...o, blocks: [...o.blocks, { id: '', label: '', time: '10:00' }] }))}><Plus className="mr-1 h-4 w-4" />Bloco</Button></div>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Ligações por bloco (limite)"><Input inputMode="numeric" value={c.limit_per_block} onChange={(e) => setC({ ...c, limit_per_block: num(e.target.value, 6) })} /></Field>
        <Field label="Respiro entre tentativas (dias)" hint="1ª, 2ª, 3ª… tentativa sem atender"><Input value={rest} onChange={(e) => setRest(e.target.value)} /></Field>
        <Field label="Pausar na tentativa nº" hint="Depois disso vai para o follow infinito"><Input inputMode="numeric" value={c.max_attempts} onChange={(e) => setC({ ...c, max_attempts: num(e.target.value, 6) })} /></Field>
      </div>
      <div><p className="text-xs text-muted-foreground">Dias de ligação</p><div className="mt-1 flex gap-2">{DAYS.map((d, i) => <button key={d} type="button" onClick={() => toggleDay(i)} className={`h-8 w-11 rounded-md border text-xs ${c.business_days.includes(i) ? 'border-border bg-accent font-medium text-foreground' : 'border-border bg-card'}`}>{d}</button>)}</div></div>
      <div>
        <h3 className="text-sm font-semibold text-foreground">Agendas</h3>
        <p className="text-xs text-muted-foreground">“Bloqueada também por” lista as agendas que impedem este dono (ex.: o ARCO bloqueia o Rubens). Use a chave da outra agenda.</p>
        <div className="mt-2 flex flex-col gap-2">{owners.map((o, i) => (
          <div key={i} className="grid gap-2 md:grid-cols-[120px_1fr_1fr_auto]"><Input className="h-8" value={o.key} placeholder="chave" onChange={(e) => setOwners((l) => l.map((x, n) => (n === i ? { ...x, key: slug(e.target.value) } : x)))} /><Input className="h-8" value={o.label} placeholder="Nome" onChange={(e) => setOwners((l) => l.map((x, n) => (n === i ? { ...x, label: e.target.value } : x)))} /><Input className="h-8" value={(o.also || []).join(', ')} placeholder="Bloqueada também por (chaves)" onChange={(e) => setOwners((l) => l.map((x, n) => (n === i ? { ...x, also: e.target.value.split(',').map((y) => slug(y.trim())).filter(Boolean) } : x)))} /><button type="button" aria-label="Remover" className="text-muted-foreground/70 hover:text-destructive" onClick={() => setOwners((l) => l.filter((_, n) => n !== i))}><Trash2 className="h-4 w-4" /></button></div>))}
          <Button size="sm" variant="outline" className="self-start" onClick={() => setOwners((l) => [...l, { key: '', label: '', also: [] }])}><Plus className="mr-1 h-4 w-4" />Agenda</Button></div>
      </div>
      {err && <p className="text-sm text-destructive">{err}</p>}
      <div><Button disabled={busy} onClick={save}>Salvar e continuar</Button></div>
    </div>
  );
}

// ---------- passo 7: mensagens ----------
function StepMessages({ cfg, conf, clinicId, busy, run }) {
  const left = missingDefaults(DEFAULT_TEMPLATES, conf.saved).length;
  const [sdr, setSdr] = useState((cfg.company.voice || '').split(',')[0].trim() || 'Rubens');
  const [doctor, setDoctor] = useState((cfg.company.persona || '').replace(/^Dra?\.\s*/i, '') || 'Adriano Scaff');
  const byGroup = useMemo(() => conf.saved.reduce((m, t) => { m[t.group] = (m[t.group] || 0) + 1; return m; }, {}), [conf.saved]);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-foreground/80">{conf.saved.length} mensagem(ns) e roteiro(s) nesta empresa. {left > 0 ? `A biblioteca padrão tem ${left} que ainda não estão aqui.` : 'A biblioteca padrão já está toda aqui.'}</p>
      {left > 0 && (
        <div className="grid gap-3 rounded-lg border border-border p-3 md:grid-cols-2">
          <Field label="Nome do SDR nas mensagens" hint="Troca “Rubens” nos textos padrão"><Input value={sdr} onChange={(e) => setSdr(e.target.value)} /></Field>
          <Field label="Nome do médico/voz do Instagram" hint="Troca “Adriano Scaff” nos textos padrão"><Input value={doctor} onChange={(e) => setDoctor(e.target.value)} /></Field>
          <div className="md:col-span-2"><Button disabled={busy} onClick={() => run(async () => { const n = await seedTemplates(clinicId, conf.saved, { sdr: sdr.trim(), doctor: doctor.trim() }); await conf.reload(); window.alert(`${n} mensagem(ns) adicionada(s).`); })}>Carregar biblioteca padrão ({left})</Button></div>
        </div>
      )}
      {Object.keys(byGroup).length > 0 && <p className="text-xs text-muted-foreground">{Object.entries(byGroup).map(([g, n]) => `${g}: ${n}`).join(' · ')}</p>}
      <Link to="/biblioteca" className="text-sm font-medium text-foreground underline">Editar, criar e organizar as mensagens</Link>
      <p className="text-xs text-muted-foreground/70">As mensagens têm regras de cópia embutidas (sem preço por mensagem, sem cobrança, terminar com pergunta…) e avisam na hora de salvar.</p>
    </div>
  );
}

// ---------- passo 9: revisão ----------
function StepReview({ cfg, conf, busy, run, clinicId }) {
  const [voip, setVoip] = useState(null);
  useEffect(() => { base44.functions.invoke('voip', { action: 'voip_status', clinic_id: clinicId }).then((r) => setVoip(r.data)).catch(() => setVoip({})); }, [clinicId]);
  const items = [
    ['Empresa e voz', !!cfg.company.display_name, 'Preencha o nome de exibição.'],
    ['Contas do Instagram', cfg.accounts.length > 0 && !!conf.row?.accounts, `${cfg.accounts.map((a) => a.label).join(', ')}`],
    ['Metas e sequência', !!conf.row?.goals, 'Usando as metas padrão (80/20/8/6/2/1).'],
    ['SDR', !!conf.row?.sdr, 'Usando as faixas padrão.'],
    ['Ligações e agendas', !!conf.row?.calls, 'Usando os blocos padrão (9h, 13h, 17h).'],
    ['Telefonia', voip?.account && voip.account.provider !== 'none' ? voip.account.status === 'connected' : null, voip?.account?.provider && voip.account.provider !== 'none' ? 'Teste a conexão.' : 'Opcional: sem VOIP, o botão Ligar abre o telefone do aparelho.'],
    ['Mensagens padrão', conf.saved.length > 0, 'Carregue a biblioteca padrão.'],
    ['Webhooks de saída', (cfg.integrations.webhooks || []).length > 0 ? true : null, 'Opcional.'],
  ];
  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y divide-border rounded-lg border border-border">{items.map(([n, ok, hint]) => (
        <li key={n} className="flex items-center justify-between gap-2 p-2 text-sm"><span className="font-medium text-foreground">{n}</span><span className={`text-xs ${ok === true ? 'text-success' : ok === null ? 'text-muted-foreground/70' : 'text-warning'}`}>{ok === true ? 'ok' : hint}</span></li>))}</ul>
      <div className="flex items-center gap-2"><Button disabled={busy} onClick={() => run(async () => { await conf.save({ setup: { ...(conf.row?.setup || {}), step: STEPS.length - 1, done: true, completed_at: new Date().toISOString() } }); }, 'Configuração concluída.')}>Concluir configuração</Button>
        <Link to="/" className="inline-flex h-9 items-center rounded-md border border-border px-3 text-sm hover:bg-muted/60">Ir para o Início</Link></div>
      {conf.row?.setup?.done && <p className="text-xs text-success">Concluída em {new Date(conf.row.setup.completed_at || Date.now()).toLocaleDateString('pt-BR')}. Você pode voltar a qualquer passo e ajustar.</p>}
      <p className="text-xs text-muted-foreground/70">Para configurar outra empresa, volte ao passo 1 e escolha ou crie a empresa.</p>
    </div>
  );
}
