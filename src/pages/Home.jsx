import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUp, Loader2, Mic } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useClinic } from '@/lib/ClinicContext';
import { useFlow } from '@/lib/FlowContext';
import { usePermissions } from '@/lib/permissions';
import { nomeDe } from '@/lib/acoes';
import { LIMITE, faxina, filaDoDia } from '@/lib/fila';
import { addDays, fmtDate, today } from '@/lib/prospect';
import { errMsg } from '@/lib/prospect-actions';
import { Empty, Notice } from '@/components/shell/Page';
import MasterDashboard from '@/components/MasterDashboard';
import Fila from '@/components/work/Fila';
import { useAssistente } from '@/components/work/abrir';
import { cn } from '@/lib/utils';

const IN = ['resposta-lead', 'lead-respondeu', 'wa-resposta'];
const isSent = (t) => (t.type.startsWith('msg-') && t.type !== 'msg-ativacao-bloqueada') || t.type === 'wa-followup';
const hello = (h = new Date().getHours()) => (h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite');

export default function Home() {
  const { isMaster, scope, selectedClinic } = useClinic();
  const { can, role } = usePermissions();
  if (isMaster && (!scope || !selectedClinic)) return <MasterDashboard />;
  if (!selectedClinic) return <div className="page"><Empty title="Você ainda não faz parte de uma empresa.">Peça a quem administra para convidar o seu e-mail.</Empty></div>;
  if (!can('Prospecção', 'view')) return <div className="page"><Empty title={`${hello()}!`}>{role ? 'Use o menu para abrir as áreas liberadas para você.' : 'Seu acesso foi criado, mas ainda falta liberar as áreas. Peça a quem administra para escolher a sua função em Equipe.'}</Empty></div>;
  return <Work />;
}

/** Quantas já foram resolvidas hoje neste aparelho: é o que faz a cota do dia terminar em vez de encher de novo. */
function useCota(chave) {
  const k = `rubro.fila.${chave}.${today()}`;
  const le = () => { try { const [f, x] = JSON.parse(localStorage.getItem(k)) || []; return { feitas: f || 0, extra: x || 0 }; } catch { return { feitas: 0, extra: 0 }; } };
  const [c, setC] = useState(le);
  useEffect(() => { setC(le()); }, [k]); // eslint-disable-line react-hooks/exhaustive-deps
  const muda = useCallback((f, x) => setC((v) => {
    const n = { feitas: Math.max(0, v.feitas + f), extra: v.extra + x };
    try { localStorage.setItem(k, JSON.stringify([n.feitas, n.extra])); } catch { /* navegação privada */ }
    return n;
  }), [k]);
  return [c, muda];
}

function Panel({ title, action, children, className }) {
  return <section className={cn('surface p-5', className)}><div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-[15px] font-semibold">{title}</h2>{action}</div>{children}</section>;
}
const More = ({ to, children }) => <Link to={to} className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">{children}<ArrowRight className="h-3.5 w-3.5" /></Link>;

/** Hoje: contar o que aconteceu, trabalhar a fila e ver os próximos compromissos. Mais nada. */
function Work() {
  const { user } = useAuth();
  const { leads, error, cfg, scopeIds, openLead } = useFlow();
  const { can } = usePermissions();
  const abrir = useAssistente();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [texto, setTexto] = useState('');
  const hoje = today();
  const scopeKey = scopeIds.join(',');
  const seesInbox = can('Comunicação', 'view');

  const load = useCallback(async () => {
    const clinic_id = { $in: scopeKey.split(',') };
    const E = base44.entities;
    try {
      const [touches, calls, events, unread] = await Promise.all([
        E.ProspectTouch.filter({ clinic_id, date: today() }, '-date', 2000, 0, ['type', 'date']),
        E.CallQueueItem.filter({ clinic_id, next_date: { $lte: today() } }, 'next_date', 500, 0, ['status']),
        E.AgendaEvent.filter({ clinic_id, date: { $gte: today(), $lte: addDays(today(), 7) } }, 'date', 100),
        seesInbox ? E.Conversation.filter({ clinic_id, unread_count: { $gt: 0 } }, '-last_message_at', 50, 0, ['status']).catch(() => []) : [],
      ]);
      setD({ touches, calls: calls.filter((q) => !q.status || q.status === 'ativo').length, events: events.filter((e) => !['cancelado', 'reagendado', 'realizado', 'no-show'].includes(e.status)), unread: unread.filter((c) => c.status !== 'closed').length });
      setErr('');
    } catch (e) { setErr(errMsg(e)); }
  }, [scopeKey, seesInbox]);
  useEffect(() => { load(); }, [load, leads]);

  const [cota, muda] = useCota(scopeKey);
  const q = useMemo(() => filaDoDia(leads || [], { cfg, hoje, limite: Math.max(0, LIMITE + cota.extra - cota.feitas) }), [leads, cfg, hoje, cota]);
  const paradas = useMemo(() => faxina(leads || [], { cfg, hoje }).reduce((n, g) => n + g.linhas.length, 0), [leads, cfg, hoje]); // o mesmo número da tela Faxina
  const meetings = useMemo(() => {
    const ev = (d?.events || []).map((e) => ({ id: e.id, date: e.date, time: e.time || '', title: e.title || 'Compromisso', lead_id: e.lead_id }));
    const known = new Set(ev.map((e) => `${e.lead_id}|${e.date}`));
    for (const l of leads || []) if (l.sdr_stage === 'agendado' && l.sdr_meeting_date >= hoje && l.sdr_meeting_date <= addDays(hoje, 7) && !known.has(`${l.id}|${l.sdr_meeting_date}`)) ev.push({ id: `l${l.id}`, date: l.sdr_meeting_date, time: '', title: `Reunião com ${nomeDe(l)}`, lead_id: l.id });
    return ev.sort((a, b) => `${a.date}${a.time || '99'}`.localeCompare(`${b.date}${b.time || '99'}`));
  }, [d, leads, hoje]);

  const firstName = (user?.display_name || user?.full_name || '').replace(/^Dra?\.\s*/, '').split(' ')[0];
  const enviadas = (d?.touches || []).filter((t) => t.type && isSent(t)).length;
  const respostas = (d?.touches || []).filter((t) => IN.includes(t.type)).length;
  const manda = (e) => { e.preventDefault(); if (texto.trim()) { abrir({ inicial: texto }); setTexto(''); } };

  return (
    <div className="page space-y-6">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h1 className="font-display text-[28px] font-medium leading-tight md:text-[32px]">{hello()}{firstName ? `, ${firstName}` : ''}.</h1>
        <p className="text-sm text-muted-foreground">{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      </header>
      {(err || error) && <Notice>{err || error}</Notice>}
      {abrir && (
        <form onSubmit={manda} className="flex items-center gap-2 rounded-2xl border border-border bg-card py-2 pl-5 pr-2 focus-within:ring-2 focus-within:ring-ring">
          <input value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="O que aconteceu?" placeholder="O que aconteceu?" className="h-11 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground" />
          {texto.trim() ? <Button type="submit" size="icon" aria-label="Enviar" className="h-11 w-11 shrink-0 rounded-xl"><ArrowUp className="h-5 w-5" /></Button> : <Button type="button" size="icon" variant="ghost" aria-label="Falar" title="Falar" className="h-11 w-11 shrink-0 rounded-xl" onClick={() => abrir({ ouvir: true })}><Mic className="h-5 w-5" /></Button>}
        </form>
      )}
      {!leads && !error ? <div className="grid place-items-center py-24"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div> : leads && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
          <Fila linhas={q.fila} feitas={cota.feitas} onFeitas={(n) => muda(n, 0)} vazio={q.depois.length ? <><p className="text-sm text-muted-foreground">O combinado de hoje está feito. Ainda há {q.depois.length.toLocaleString('pt-BR')} esperando a vez.</p><Button className="mt-2" variant="outline" onClick={() => muda(0, 10)}>Adiantar mais 10</Button></> : <p className="text-sm text-muted-foreground">Nada mais pede atenção hoje.</p>} />
          <div className="min-w-0 space-y-5">
            {paradas > 0 && <Panel title="Faxina" action={<More to="/faxina">Resolver em lote</More>}><p className="text-sm text-muted-foreground"><b className="text-foreground">{paradas.toLocaleString('pt-BR')}</b> {paradas === 1 ? 'pessoa' : 'pessoas'} com a próxima ação parada. Resolva por grupo, de uma vez.</p></Panel>}
            <Panel title="Próximos compromissos" action={<More to="/schedule">Agenda</More>}>
              {meetings.length === 0 ? <p className="text-sm text-muted-foreground">Nada marcado para os próximos 7 dias.</p> : (
                <ul className="space-y-3">{meetings.slice(0, 6).map((m) => <li key={m.id} className="flex gap-3 text-sm"><span className="w-[5.5rem] shrink-0 tabular-nums text-muted-foreground">{m.date === hoje ? 'Hoje' : fmtDate(m.date)}{m.time ? ` ${m.time}` : ''}</span><button type="button" disabled={!m.lead_id} onClick={() => openLead({ id: m.lead_id })} className="min-w-0 truncate text-left font-medium enabled:hover:underline">{m.title}</button></li>)}</ul>
              )}
            </Panel>
            {(d?.unread > 0 || d?.calls > 0) && <Panel title="Também esperando">
              <ul className="space-y-2 text-sm">
                {d.unread > 0 && <li><Link to="/inbox" className="hover:underline">{d.unread} {d.unread === 1 ? 'conversa não lida' : 'conversas não lidas'}</Link></li>}
                {d.calls > 0 && <li><Link to="/ligacoes" className="hover:underline">{d.calls} na fila de ligações</Link></li>}
              </ul>
            </Panel>}
            <Panel title="O dia até agora" action={<More to="/prospect?tab=metas">Metas</More>}><p className="text-sm text-muted-foreground"><b className="text-foreground">{enviadas}</b> {enviadas === 1 ? 'mensagem enviada' : 'mensagens enviadas'} e <b className="text-foreground">{respostas}</b> {respostas === 1 ? 'resposta' : 'respostas'}.</p></Panel>
          </div>
        </div>
      )}
    </div>
  );
}
