import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Clock, Copy, Loader2, MessageCircle, Phone, PhoneCall, PhoneOff, Plus, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useFlow } from '@/lib/FlowContext';
import { digits } from '@/lib/calls';
import { addDays, fmtDate, today, waUrl } from '@/lib/prospect';
import { bubbles, fillTemplate } from '@/lib/prospect-templates';
import { errMsg, markAnswered, markFollowSent, markNoAnswer, postpone, voipCall } from '@/lib/prospect-actions';
import { Empty, Notice, PageHeader, Segmented } from '@/components/shell/Page';
import { AddDialog, AnswerDialog } from '@/components/calls/CallDialogs';
import ScriptReader, { sectionsOf } from '@/components/calls/ScriptReader';
import Md from '@/components/prospect/Md';
import { cn } from '@/lib/utils';

const telUrl = (v) => { const d = digits(v); return d.length >= 10 ? `tel:+${d.length <= 11 ? '55' + d : d}` : null; };
const active = (q) => !q.status || q.status === 'ativo';
const firstName = (n) => (n || '').replace(/^Dra?\.?\s*/i, '').split(' ')[0];
const linkBtn = 'inline-flex h-9 items-center gap-1.5 rounded-md border border-input bg-card px-3 text-sm font-medium transition-colors hover:bg-accent';
const byDue = (a, b) => (a.priority || 9) - (b.priority || 9) || (a.next_date || '9').localeCompare(b.next_date || '9') || (a.position || 0) - (b.position || 0);

export default function Calls() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { clinicId, scopeIds, isHoldingView, clinicName, cfg, conf, openLead } = useFlow();
  const [params, setParams] = useSearchParams();
  const [queue, setQueue] = useState(null);
  const [logs, setLogs] = useState([]);
  const [events, setEvents] = useState([]);
  const [voip, setVoip] = useState(null);
  const [err, setErr] = useState('');
  const [view, setView] = useState('agora');
  const [q, setQ] = useState('');
  const [answer, setAnswer] = useState(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [follow, setFollow] = useState(null); // mensagem pronta logo depois de "não atendeu"
  const [scriptId, setScriptId] = useState('');
  const scopeKey = scopeIds.join(',');
  const openId = params.get('id');
  const open = (id) => setParams(id ? { id } : {}, { replace: true });

  const load = useCallback(async () => {
    if (!scopeKey) return;
    const clinic_id = { $in: scopeKey.split(',') };
    try {
      const [a, l, e] = await Promise.all([
        base44.entities.CallQueueItem.filter({ clinic_id }, 'position', 1000),
        base44.entities.CallLog.filter({ clinic_id, date: { $gte: addDays(today(), -30) } }, '-date', 1000),
        base44.entities.AgendaEvent.filter({ clinic_id, date: { $gte: today() } }, 'date', 500),
      ]);
      setQueue(a); setLogs(l); setEvents(e); setErr('');
    } catch (x) { setErr(errMsg(x)); setQueue((v) => v || []); }
  }, [scopeKey]);
  useEffect(() => { setQueue(null); load(); }, [load]);
  useEffect(() => { if (clinicId) voipCall('voip_status', clinicId).then(setVoip).catch(() => setVoip(null)); }, [clinicId]);
  useEffect(() => {
    let t;
    const bump = () => { clearTimeout(t); t = setTimeout(load, 1200); };
    const offs = [base44.entities.CallLog.subscribe(bump), base44.entities.CallQueueItem.subscribe(bump)];
    return () => { offs.forEach((o) => o()); clearTimeout(t); };
  }, [load]);

  const groups = useMemo(() => {
    const all = queue || [];
    return {
      agora: all.filter((x) => active(x) && x.next_date && x.next_date <= today()).sort(byDue),
      depois: all.filter((x) => active(x) && (!x.next_date || x.next_date > today())).sort((a, b) => (a.next_date || '9').localeCompare(b.next_date || '9') || byDue(a, b)),
      fora: all.filter((x) => !active(x)),
    };
  }, [queue]);
  const needle = q.trim().toLowerCase();
  const list = useMemo(() => (needle ? (queue || []).filter((x) => `${x.name} ${x.wa} ${x.info} ${x.origin}`.toLowerCase().includes(needle)) : groups[view]), [needle, queue, groups, view]);
  const item = (queue || []).find((x) => x.id === openId) || null;
  const pendingFollow = logs.filter((l) => l.follow_pending && !l.follow_sent);
  const pendingOutcome = logs.filter((l) => l.result === 'atendeu' && !l.outcome);
  const doneToday = logs.filter((l) => l.date === today());
  const voipOn = voip?.account?.provider === 'twilio' && voip?.account?.status === 'connected';

  const run = async (fn, ok) => {
    setBusy(true); setErr('');
    try { const r = await fn(); if (ok) toast({ title: ok }); await load(); return r; } catch (x) { setErr(errMsg(x)); return null; } finally { setBusy(false); }
  };
  const copy = (txt, what = 'Copiado') => navigator.clipboard?.writeText(txt).then(() => toast({ title: what })).catch(() => {});
  const followParts = (it) => (it?.msg ? bubbles(fillTemplate(it.msg, { nome: firstName(it.name), rubens: cfg.company.voice.split(',')[0] }).text) : []);
  const goNext = (from) => { const rest = groups.agora.filter((x) => x.id !== from); open(rest[0]?.id || null); };

  const noAnswer = async (it) => {
    const r = await run(() => markNoAnswer({ clinicId: it.clinic_id, cfg, queue, item: it, date: today(), block: it.next_block || cfg.calls.blocks[0]?.id, user }), null);
    if (!r) return;
    toast({ title: r.paused ? 'Sexta tentativa: foi para o follow infinito' : `Volta em ${fmtDate(r.patch.next_date)}, bloco das ${r.patch.next_block}` });
    if (it.msg) setFollow({ id: it.id }); else goNext(it.id);
  };

  if (!clinicId) return <div className="page"><Empty title="Escolha uma empresa para ver as ligações." /></div>;

  const own = item ? sectionsOf(item.script) : [];
  const generic = conf.templates.filter((t) => t.kind === 'roteiro' && t.active !== false);
  const chosen = generic.find((t) => t.id === scriptId) || (own.length ? null : generic[0]);
  const sections = chosen ? sectionsOf(chosen.sections) : own;
  const lastFollow = item && pendingFollow.find((l) => l.queue_key === item.id);
  const parts = followParts(item);
  const sendFollow = (l, it) => run(() => markFollowSent({ log: l, user }), 'Mensagem registrada na ficha').then(() => { setFollow(null); if (it) goNext(it.id); });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader title="Ligações" className={cn('px-4 pb-4 pt-6 md:px-8', openId && 'max-md:hidden')} sub={queue ? `${groups.agora.length} para ligar agora. Hoje: ${doneToday.length} ${doneToday.length === 1 ? 'ligação feita' : 'ligações feitas'}, ${doneToday.filter((l) => l.result === 'atendeu').length} ${doneToday.filter((l) => l.result === 'atendeu').length === 1 ? 'atendida' : 'atendidas'}.` : ' '}>
        <Button variant="outline" onClick={() => setAdding(true)}><Plus className="mr-1.5 h-4 w-4" />Adicionar à fila</Button>
      </PageHeader>
      {err && <div className="px-4 pb-3 md:px-8"><Notice>{err}</Notice></div>}

      <div className="grid min-h-0 flex-1 border-t border-border md:grid-cols-[320px_1fr] lg:grid-cols-[360px_1fr]">
        <aside className={cn('flex min-h-0 flex-col border-r border-border', item && 'max-md:hidden')}>
          <div className="space-y-2 p-3">
            <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar na fila" aria-label="Buscar na fila" />
            {!needle && <Segmented label="Fila" value={view} onChange={setView} className="flex [&>button]:flex-1 [&>button]:justify-center" options={[['agora', 'Agora', groups.agora.length], ['depois', 'Depois', groups.depois.length], ['fora', 'Encerradas', groups.fora.length]]} />}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
            {pendingOutcome.length > 0 && (
              <section className="mb-2 rounded-lg bg-warning/10 p-3">
                <h2 className="text-[13px] font-semibold text-warning">Atendidas sem desfecho</h2>
                {pendingOutcome.map((l) => { const it = queue?.find((x) => x.id === l.queue_key); return <button key={l.id} type="button" disabled={!it} className="mt-1 block w-full truncate text-left text-sm underline-offset-4 hover:underline disabled:no-underline" onClick={() => setAnswer({ item: it, logId: l.id })}>{l.name || l.wa}, {fmtDate(l.date)}{it ? '' : ' (fora da fila)'}</button>; })}
              </section>
            )}
            {pendingFollow.length > 0 && (
              <section className="mb-2 rounded-lg bg-info/10 p-3">
                <h2 className="text-[13px] font-semibold text-info">Falta mandar mensagem ({pendingFollow.length})</h2>
                {pendingFollow.slice(0, 6).map((l) => <button key={l.id} type="button" className="mt-1 block w-full truncate text-left text-sm underline-offset-4 hover:underline" onClick={() => { open(l.queue_key); setFollow({ id: l.queue_key }); }}>{l.name || l.wa}, {fmtDate(l.date)}</button>)}
              </section>
            )}
            {!queue ? <div className="grid place-items-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
              : list.length === 0 ? <Empty title={needle ? 'Ninguém com esse nome na fila.' : view === 'agora' ? 'Nenhuma ligação para agora.' : 'Nada aqui.'}>{!needle && view === 'agora' && 'Abra a ficha de uma pessoa e use “Pôr na fila de ligações”.'}</Empty>
              : (
                <ul>
                  {list.map((x) => (
                    <li key={x.id}>
                      <button type="button" aria-current={x.id === openId} onClick={() => { open(x.id); setScriptId(''); }} className={cn('block w-full rounded-lg px-3 py-2.5 text-left transition-colors', x.id === openId ? 'bg-accent' : 'hover:bg-accent/60')}>
                        <span className="flex items-baseline justify-between gap-2"><span className="truncate text-sm font-medium">{x.name || x.wa}</span>{Number(x.priority) === 1 && <span className="shrink-0 text-xs font-medium text-primary">Prioridade</span>}</span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{[x.next_date && (x.next_date < today() ? `desde ${fmtDate(x.next_date)}` : x.next_date === today() ? `hoje, ${x.next_block || ''}` : `${fmtDate(x.next_date)}, ${x.next_block || ''}`), x.attempts ? `${x.attempts} ${x.attempts === 1 ? 'tentativa' : 'tentativas'}` : 'primeira ligação', isHoldingView ? clinicName(x.clinic_id) : x.origin].filter(Boolean).join(' · ')}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
          </div>
        </aside>

        {!item ? (
          <div className="grid place-items-center max-md:hidden"><Empty title="Escolha alguém da fila">O roteiro abre aqui, em letra grande, com o contexto da pessoa e os botões para registrar o resultado.{groups.agora[0] && <Button className="mt-4" onClick={() => open(groups.agora[0].id)}>Começar por {groups.agora[0].name || groups.agora[0].wa}</Button>}</Empty></div>
        ) : (
          <section className="flex min-h-0 flex-col" aria-label={`Ligação com ${item.name || item.wa}`}>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-8">
              <div className="mx-auto max-w-4xl">
                <button type="button" className="mb-3 flex items-center gap-1 text-sm text-muted-foreground md:hidden" onClick={() => open(null)}><ArrowLeft className="h-4 w-4" />Fila</button>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-xl font-semibold">{item.name || 'Sem nome'}</h2>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                      <button type="button" className="inline-flex items-center gap-1 tabular-nums text-foreground hover:underline" onClick={() => copy(item.wa, 'Telefone copiado')}>{item.wa}<Copy className="h-3 w-3" /></button>
                      {[item.closer && `quem conduz: ${item.closer}`, item.origin && `origem: ${item.origin}`, isHoldingView && clinicName(item.clinic_id)].filter(Boolean).map((x) => <span key={x}>· {x}</span>)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {voipOn && <Button disabled={busy} onClick={() => run(async () => { const r = await voipCall('voip_dial', item.clinic_id, { to: item.tel || item.wa, queue_id: item.id }); toast({ title: r.message }); })}><PhoneCall className="mr-1.5 h-4 w-4" />Ligar pelo sistema</Button>}
                    {telUrl(item.tel || item.wa) && <a className={linkBtn} href={telUrl(item.tel || item.wa)}><Phone className="h-4 w-4" />Ligar</a>}
                    {waUrl(item.wa) && <a className={linkBtn} href={waUrl(item.wa)} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" />WhatsApp</a>}
                    {item.lead_id && <button type="button" className={linkBtn} onClick={() => openLead({ id: item.lead_id, clinic_id: item.clinic_id })}><UserRound className="h-4 w-4" />Ficha</button>}
                  </div>
                </div>

                {(follow?.id === item.id || lastFollow) && parts.length > 0 && (
                  <section className="mt-5 rounded-xl border border-info/25 bg-info/10 p-4">
                    <h3 className="text-sm font-semibold">Não atendeu: mande a mensagem</h3>
                    <div className="mt-2 space-y-1.5">{parts.map((b, k) => <button key={k} type="button" title="Copiar" className="block max-w-prose rounded-lg bg-card px-3 py-2 text-left text-sm hover:bg-accent" onClick={() => copy(b)}>{b}</button>)}</div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {waUrl(item.wa) && <a className={linkBtn} href={`${waUrl(item.wa)}?text=${encodeURIComponent(parts.join('\n'))}`} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" />Abrir no WhatsApp com o texto</a>}
                      {lastFollow && <Button disabled={busy} onClick={() => sendFollow(lastFollow, item)}><Check className="mr-1.5 h-4 w-4" />Mandei</Button>}
                      <Button variant="ghost" onClick={() => { setFollow(null); goNext(item.id); }}>Depois</Button>
                    </div>
                  </section>
                )}

                {item.info && <section className="mt-6"><h3 className="text-[13px] font-medium text-muted-foreground">Quem é</h3><Md text={item.info} className="mt-1.5 max-w-prose" /></section>}

                <section className="surface mt-6 p-5 md:p-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">Roteiro{chosen ? `: ${chosen.name}` : ' desta pessoa'}</h3>
                    {generic.length > 0 && (
                      <select className="native-select w-auto max-w-full" aria-label="Trocar o roteiro" value={chosen?.id || ''} onChange={(e) => setScriptId(e.target.value)}>
                        {own.length > 0 && <option value="">Roteiro desta pessoa</option>}
                        {generic.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                    )}
                  </div>
                  <ScriptReader sections={sections} id={`${item.id}${chosen?.id || ''}`} keys />
                </section>

                {parts.length > 0 && follow?.id !== item.id && !lastFollow && (
                  <details className="mt-5 text-sm"><summary className="cursor-pointer text-muted-foreground hover:text-foreground">Mensagem pronta para quando não atende</summary><div className="mt-2 space-y-1.5">{parts.map((b, k) => <p key={k} className="max-w-prose rounded-lg bg-muted px-3 py-2">{b}</p>)}</div></details>
                )}
                {Array.isArray(item.blocks) && item.blocks.length > 0 && <p className="mt-5 text-xs text-muted-foreground">Tentativas: {item.blocks.map((b) => `${fmtDate(b.date)} ${b.block || ''} ${b.result === 'atendeu' ? 'atendeu' : 'não atendeu'}`).join(', ')}</p>}
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border bg-card px-4 py-3 max-sm:[&>button]:flex-1 md:px-8">
              <span className="mr-auto text-sm text-muted-foreground max-sm:hidden">Como foi a ligação?</span>
              <Button variant="ghost" disabled={busy} onClick={() => run(() => postpone({ cfg, queue, item }), 'Adiado para o próximo bloco livre').then(() => goNext(item.id))}><Clock className="h-4 w-4 max-sm:hidden" />Adiar</Button>
              <Button variant="outline" disabled={busy} onClick={() => noAnswer(item)}><PhoneOff className="h-4 w-4 max-sm:hidden" />Não atendeu</Button>
              <Button disabled={busy} onClick={() => setAnswer({ item })}><Check className="mr-1.5 h-4 w-4" />Atendeu</Button>
            </div>
          </section>
        )}
      </div>

      {answer && <AnswerDialog {...answer} cfg={cfg} events={events} busy={busy} onClose={() => setAnswer(null)}
        onSave={(a) => run(async () => { await markAnswered({ clinicId: answer.item.clinic_id, cfg, item: answer.item, logId: answer.logId, user, ...a }); setAnswer(null); goNext(answer.item.id); }, 'Ligação registrada')} />}
      {adding && <AddDialog clinicId={clinicId} cfg={cfg} queue={queue || []} templates={conf.templates} onClose={() => setAdding(false)} onDone={async () => { setAdding(false); await load(); }} />}
    </div>
  );
}
