import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useClinic } from '@/lib/ClinicContext';
import { useFlow } from '@/lib/FlowContext';
import { usePermissions } from '@/lib/permissions';
import { workQueues } from '@/lib/flow';
import { addDays, fmtDate, today } from '@/lib/prospect';
import { readDiary } from '@/lib/diary';
import { errMsg } from '@/lib/prospect-actions';
import { Empty, Notice, Segmented } from '@/components/shell/Page';
import MasterDashboard from '@/components/MasterDashboard';
import ActivityChart from '@/components/home/ActivityChart';
import { cn } from '@/lib/utils';

const IN = ['resposta-lead', 'lead-respondeu', 'wa-resposta'];
const isSent = (t) => (t.type.startsWith('msg-') && t.type !== 'msg-ativacao-bloqueada') || t.type === 'wa-followup';
const nameOf = (l) => l.full_name || l.name || (l.handle ? `@${l.handle}` : l.sdr_phone || 'Sem nome');
const hello = (h = new Date().getHours()) => (h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite');
const ago = (days) => (days === 0 ? 'hoje' : days === -1 ? 'ontem' : days < 0 ? `há ${-days} dias` : `em ${days} dias`);

export default function Home() {
  const { isMaster, scope, selectedClinic } = useClinic();
  const { can, role } = usePermissions();
  if (isMaster && (!scope || !selectedClinic)) return <MasterDashboard />;
  if (!selectedClinic) return <div className="page"><Empty title="Você ainda não faz parte de uma empresa.">Peça a quem administra para convidar o seu e-mail.</Empty></div>;
  if (!can('Prospecção', 'view')) return <div className="page"><Empty title={`${hello()}!`}>{role ? 'Use o menu para abrir as áreas liberadas para você.' : 'Seu acesso foi criado, mas ainda falta liberar as áreas. Peça a quem administra para escolher a sua função em Equipe.'}</Empty></div>;
  return <Work />;
}

function Panel({ title, action, children, className }) {
  return <section className={cn('surface p-5', className)}><div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-[15px] font-semibold">{title}</h2>{action}</div>{children}</section>;
}
const More = ({ to, children }) => <Link to={to} className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">{children}<ArrowRight className="h-3.5 w-3.5" /></Link>;

function Work() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { leads, error, cfg, scopeIds, isHoldingView, clinicName, clinic, openLead } = useFlow();
  const { scopeName } = useClinic();
  const { can } = usePermissions();
  const seesInbox = can('Comunicação', 'view');
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('');
  const hoje = today();
  const scopeKey = scopeIds.join(',');

  const load = useCallback(async () => {
    const clinic_id = { $in: scopeKey.split(',') };
    const E = base44.entities;
    try {
      const [touches, queue, calls, events, notes, unread] = await Promise.all([
        E.ProspectTouch.filter({ clinic_id, date: { $gte: addDays(today(), -13) } }, '-date', 5000, 0, ['type', 'date']),
        E.CallQueueItem.filter({ clinic_id, next_date: { $lte: today() } }, 'next_date', 500, 0, ['name', 'wa', 'status', 'priority', 'next_date', 'next_block', 'attempts', 'origin', 'clinic_id']),
        E.CallLog.filter({ clinic_id, date: today() }, '-time', 300, 0, ['result', 'date']),
        E.AgendaEvent.filter({ clinic_id, date: { $gte: today(), $lte: addDays(today(), 7) } }, 'date', 100),
        E.OpsNote.filter({ clinic_id, collection: 'diario' }, '-doc_id', 1),
        seesInbox ? E.Conversation.filter({ clinic_id, unread_count: { $gt: 0 } }, '-last_message_at', 20).catch(() => []) : [],
      ]);
      setD({ touches, queue: queue.filter((q) => !q.status || q.status === 'ativo'), calls, events: events.filter((e) => !['cancelado', 'reagendado'].includes(e.status)), note: notes[0] || null, unread: unread.filter((c) => c.status !== 'closed') });
      setErr('');
    } catch (e) { setErr(errMsg(e)); }
  }, [scopeKey, seesInbox]);
  useEffect(() => { setD(null); load(); }, [load]);

  const q = useMemo(() => workQueues(leads, { cfg, hoje }), [leads, cfg, hoje]);
  const days = useMemo(() => {
    const m = Object.fromEntries(Array.from({ length: 14 }, (_, i) => addDays(hoje, i - 13)).map((x) => [x, { date: x, sent: 0, got: 0 }]));
    for (const t of d?.touches || []) { const r = m[t.date]; if (!r || !t.type) continue; if (isSent(t)) r.sent++; else if (IN.includes(t.type)) r.got++; }
    return Object.values(m);
  }, [d, hoje]);

  // reuniões: as da agenda e as que só existem na ficha do lead
  const meetings = useMemo(() => {
    const ev = (d?.events || []).map((e) => ({ id: e.id, date: e.date, time: e.time || '', title: e.title || 'Compromisso', status: e.status, lead_id: e.lead_id }));
    const known = new Set(ev.map((e) => `${e.lead_id}|${e.date}`));
    for (const l of leads || []) if (l.sdr_stage === 'agendado' && l.sdr_meeting_date >= hoje && l.sdr_meeting_date <= addDays(hoje, 7) && !known.has(`${l.id}|${l.sdr_meeting_date}`)) ev.push({ id: `l${l.id}`, date: l.sdr_meeting_date, time: '', title: `Reunião com ${nameOf(l)}`, lead_id: l.id });
    return ev.sort((a, b) => `${a.date}${a.time || '99'}`.localeCompare(`${b.date}${b.time || '99'}`));
  }, [d, leads, hoje]);

  const loading = (!leads && !error) || (!d && !err);
  const calls = (d?.queue || []).slice().sort((a, b) => (a.priority || 9) - (b.priority || 9) || String(b.next_date).localeCompare(String(a.next_date)));
  const tabs = [
    ['responder', 'Responder', q.responder.length + (d?.unread.length || 0)], ['ligar', 'Ligar', calls.length], ['follow', 'Follow-ups', q.follow.length],
    ['novos', 'Primeiro contato', q.novos.length], ['desfecho', 'Reunião sem desfecho', q.desfecho.length],
  ];
  const cur = tab || tabs.find((t) => t[2] > 0)?.[0] || 'responder';
  const firstName = (user?.display_name || user?.full_name || '').replace(/^Dra?\.\s*/, '').split(' ')[0];
  const now = days[13];
  const count = (types) => (d?.touches || []).filter((t) => t.date === hoje && types.includes(t.type)).length;
  const numbers = [['Mensagens enviadas', now.sent], ['Respostas', now.got], ['Passaram o WhatsApp', count(['whatsapp-recebido'])], ['Ligações', d?.calls.length || 0], ['Reuniões hoje', meetings.filter((m) => m.date === hoje).length]];
  const diary = d?.note ? readDiary(d.note.data) : null;
  const highlights = diary ? [...diary.entries.filter((e) => !e.quiet).map((e) => ({ t: e.title, x: e.lines.filter((l) => l.text).map((l) => (l.label && !/^Observação|Leads$/.test(l.label) ? `${l.label}: ${l.text}` : l.text)).join('. ') })), ...(diary.messages.length ? [{ t: 'Mensagens', x: diary.messages.map((m) => m.name).join(', ') }] : [])].slice(0, 4) : [];

  const talkTo = (l) => navigate(`/inbox?pessoa=${l.id}`);
  const rows = cur === 'ligar'
    ? calls.map((c) => ({ id: c.id, name: c.name || c.wa, sub: [c.attempts ? `${c.attempts} ${c.attempts === 1 ? 'tentativa' : 'tentativas'}` : 'Primeira ligação', isHoldingView ? clinicName(c.clinic_id) : c.origin].filter(Boolean).join(' · '), when: `desde ${fmtDate(c.next_date)}`, open: () => navigate(`/ligacoes?id=${c.id}`), cta: 'Abrir roteiro' }))
    : [
      ...(cur === 'responder' ? (d?.unread || []).map((c) => ({ id: c.id, name: c.display_name || c.username || c.external_user_id, sub: c.last_message_preview, when: 'mensagem nova', open: () => navigate(`/inbox?conversation=${c.id}`), cta: 'Responder' })) : []),
      ...(q[cur] || []).map((r) => ({ id: r.lead.id, name: nameOf(r.lead), sub: [cur === 'responder' ? (r.wa ? 'WhatsApp' : 'Instagram') : r.action, r.lead.specialty, isHoldingView ? clinicName(r.lead.clinic_id) : r.lead.city].filter(Boolean).join(' · '), when: ago(r.days), open: () => (cur === 'responder' || cur === 'follow' ? talkTo(r.lead) : openLead(r.lead)), cta: cur === 'responder' ? 'Responder' : cur === 'follow' ? 'Escrever' : 'Abrir ficha' })),
    ];
  const MORE = { responder: '/inbox', ligar: '/ligacoes', follow: '/social?v=hoje', novos: '/atendimento', desfecho: '/atendimento' };

  return (
    <div className="page space-y-6">
      <header>
        <h1 className="font-display text-[28px] font-medium leading-tight md:text-[32px]">{hello()}{firstName ? `, ${firstName}` : ''}.</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}, {scopeName || clinic?.name}</p>
      </header>
      {(err || error) && <Notice>{err || error}</Notice>}
      {loading ? <div className="grid place-items-center py-24"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div> : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-5">
            <Panel title="O que pede atenção agora" action={<More to={MORE[cur]}>Ver tudo</More>}>
              <Segmented label="Fila" value={cur} onChange={setTab} options={tabs} />
              {rows.length === 0 ? <Empty title="Nada pendente aqui." /> : (
                <ul className="mt-3 divide-y divide-border">
                  {rows.slice(0, 8).map((r) => (
                    <li key={r.id} className="group flex items-center gap-3 py-2.5">
                      <button type="button" onClick={r.open} className="min-w-0 flex-1 text-left"><span className="block truncate text-sm font-medium group-hover:underline group-hover:underline-offset-4">{r.name}</span><span className="block truncate text-[13px] text-muted-foreground">{r.sub}</span></button>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground max-sm:hidden">{r.when}</span>
                      <Button size="sm" variant="outline" onClick={r.open}>{r.cta}</Button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="Últimos 14 dias" action={<More to="/prospect?tab=metas">Metas e taxas</More>}><ActivityChart days={days} /></Panel>
          </div>
          <div className="min-w-0 space-y-5">
            <Panel title="Hoje"><dl className="divide-y divide-border">{numbers.map(([n, v]) => <div key={n} className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0"><dt className="text-sm text-muted-foreground">{n}</dt><dd className="text-lg font-semibold tabular-nums">{v}</dd></div>)}</dl></Panel>
            <Panel title="Próximos compromissos" action={<More to="/schedule">Agenda</More>}>
              {meetings.length === 0 ? <p className="text-sm text-muted-foreground">Nada marcado para os próximos 7 dias.</p> : (
                <ul className="space-y-3">{meetings.slice(0, 5).map((m) => <li key={m.id} className="flex gap-3 text-sm"><span className="w-[5.5rem] shrink-0 tabular-nums text-muted-foreground">{m.date === hoje ? 'Hoje' : fmtDate(m.date)}{m.time ? ` ${m.time}` : ''}</span><button type="button" disabled={!m.lead_id} onClick={() => openLead({ id: m.lead_id })} className="min-w-0 truncate text-left font-medium enabled:hover:underline">{m.title}</button></li>)}</ul>
              )}
            </Panel>
            <Panel title={d?.note ? `Diário de ${d.note.doc_id === hoje ? 'hoje' : fmtDate(d.note.doc_id)}` : 'Diário'} action={<More to="/diario">Abrir</More>}>
              {highlights.length === 0 ? <p className="text-sm text-muted-foreground">Sem registros do dia ainda.</p> : <ul className="space-y-3">{highlights.map((h) => <li key={h.t} className="text-sm"><p className="font-medium">{h.t}</p><p className="line-clamp-2 text-muted-foreground">{h.x}</p></li>)}</ul>}
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
