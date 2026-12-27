import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Copy, ExternalLink, Loader2, Send, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useFlow } from '@/lib/FlowContext';
import { placement } from '@/lib/flow';
import { TOUCH_NAME, accountsMap, fmtDate, igUrl, isBlockedLead, waUrl } from '@/lib/prospect';
import { bubbles, fillTemplate, hasBlockingIssue, lintMessage } from '@/lib/prospect-templates';
import { errMsg, logTalk } from '@/lib/prospect-actions';
import { Empty, Notice, Segmented } from '@/components/shell/Page';
import { cn } from '@/lib/utils';

const waOf = (l) => l.sdr_phone || l.whatsapp;
const isWaLead = (l) => !!waOf(l) && (l.phase === 'sdr' || !!l.sdr_stage || l.phase === 'whatsapp');
const waiting = (l) => (isWaLead(l) ? l.sdr_last_speaker === 'lead' : l.last_speaker === 'lead' && !!l.last_in_date);
const lastOf = (l) => (isWaLead(l) ? l.sdr_last_speech_date || l.last_interaction : l.last_interaction || l.last_in_date || l.last_out_date) || '';
const nameOf = (l) => l.full_name || l.name || (l.handle ? `@${l.handle}` : waOf(l) || 'Sem nome');
const IN = ['resposta-lead', 'lead-respondeu', 'wa-resposta'];
const isTalk = (t) => IN.includes(t.type) || t.type.startsWith('msg-') || t.type === 'wa-followup';
const MSG_TYPES = [['msg-ativacao', 'Ativação'], ['msg-mapeamento', 'Mapeamento'], ['msg-direcionamento', 'Direcionamento'], ['msg-followup', 'Follow-up'], ['msg-conteudo', 'Conteúdo ou convite']];
const PHASE_TYPE = (p) => (p === 'encontrado' || p === 'validado' || !p ? 'msg-ativacao' : 'msg-followup');

/**
 * Conversas pelo celular: enquanto a Meta não está conectada (ou para quem prospecta no Instagram), a pessoa escreve aqui,
 * abre o WhatsApp/Instagram com o texto pronto e o registro fica na ficha. Nada é enviado sozinho.
 */
export default function PeopleInbox({ canConnect, onChannels }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { leads, error, cfg, conf, lic, mods, isHoldingView, clinicName, menteeHandles, reload, openLead } = useFlow();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState('esperando');
  const [canal, setCanal] = useState('todos');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(60);
  const [touches, setTouches] = useState(null);
  const [text, setText] = useState('');
  const [type, setType] = useState('msg-followup');
  const [dir, setDir] = useState('out');
  const [opened, setOpened] = useState(false); // abriu o aplicativo: só vira registro quando a pessoa confirma que enviou
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const endRef = useRef(null);
  const id = params.get('pessoa');
  const lead = (leads || []).find((l) => l.id === id) || null;
  const open = (x) => setParams(x ? { pessoa: x } : {}, { replace: true });

  const people = useMemo(() => (leads || []).filter((l) => (isWaLead(l) || l.last_out_date || l.last_in_date) && !['descartado', 'bloqueado', 'nao-lead', 'duplicado'].includes(l.phase)), [leads]);
  const byChannel = useMemo(() => people.filter((l) => canal === 'todos' || (canal === 'whatsapp') === isWaLead(l)), [people, canal]);
  const nWaiting = byChannel.filter(waiting).length;
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase().replace(/^@/, '');
    const base = needle ? (leads || []).filter((l) => `${l.full_name || ''} ${l.name || ''} ${l.handle || ''} ${waOf(l) || ''} ${l.city || ''}`.toLowerCase().includes(needle)) : view === 'esperando' ? byChannel.filter(waiting) : byChannel;
    return [...base].sort((a, b) => lastOf(b).localeCompare(lastOf(a)));
  }, [leads, byChannel, view, q]);

  const load = useCallback(async () => {
    if (!id) return;
    try { setTouches((await base44.entities.ProspectTouch.filter({ lead_id: id }, '-date', 300)).sort((a, b) => `${a.date || ''} ${a.time || ''} ${a.created_date || ''}`.localeCompare(`${b.date || ''} ${b.time || ''} ${b.created_date || ''}`))); } catch (e) { setErr(errMsg(e)); setTouches([]); }
  }, [id]);
  useEffect(() => { setTouches(null); setText(''); setErr(''); setDir('out'); setOpened(false); load(); }, [load]);
  useEffect(() => { if (lead) setType(PHASE_TYPE(lead.phase)); }, [lead?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [touches]);

  const wa = !!lead && isWaLead(lead);
  const blocked = lead && !wa && isBlockedLead(lead, menteeHandles);
  const url = lead && (wa ? waUrl(waOf(lead)) : lead.handle ? `https://ig.me/m/${lead.handle}` : null);
  const options = conf.templates.filter((t) => t.kind === 'msg' && t.active !== false && (wa ? t.channel === 'whatsapp' : t.channel !== 'whatsapp'));
  const issues = text && dir === 'out' ? lintMessage(text.replace(/\n+/g, ' / '), { channel: wa ? 'whatsapp' : 'instagram', group: wa ? '' : { 'msg-ativacao': 'ativacao', 'msg-mapeamento': 'mapeamento', 'msg-direcionamento': 'direcionamento', 'msg-followup': 'followup' }[type] || '' }) : [];
  const stop = hasBlockingIssue(issues) || issues.some((i) => /Preencher antes/.test(i.msg));

  const applyTemplate = (tid) => {
    const t = options.find((x) => x.id === tid);
    if (!t) return;
    setText(bubbles(fillTemplate(t.body, { nome: lead.name || (lead.full_name || '').replace(/^Dra?\.?\s*/i, '').split(' ')[0], cidade: lead.city, especialidade: lead.specialty, rubens: cfg.company.voice.split(',')[0] }).text).join('\n'));
  };
  const save = async (direction) => {
    setBusy(true); setErr('');
    try {
      await logTalk({ lead, channel: wa ? 'whatsapp' : 'instagram', direction, text: text.trim(), type: wa ? undefined : type, user, account: wa ? undefined : lead.accounts?.[0] });
      setText(''); setDir('out'); setOpened(false);
      await Promise.all([load(), reload()]);
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  const send = () => {
    navigator.clipboard?.writeText(text.trim()).catch(() => {});
    window.open(wa ? `${url}?text=${encodeURIComponent(text.trim())}` : url, '_blank', 'noopener');
    toast({ title: 'Texto copiado', description: wa ? 'Confira e envie no WhatsApp.' : 'Cole e envie no Instagram.' });
    setOpened(true);
  };

  const at = lead && placement(lead, lic, undefined, mods);
  return (
    <div className="flex h-full min-h-0">
      <aside className={cn('flex w-full shrink-0 flex-col border-r border-border md:w-[340px]', lead && 'max-md:hidden')}>
        <div className="space-y-2.5 px-4 pb-3 pt-6">
          <div className="flex items-center justify-between gap-2"><h1 className="text-2xl font-semibold">Conversas</h1>{onChannels && <Button size="sm" variant="ghost" onClick={onChannels}>Canais conectados</Button>}</div>
          <Input type="search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(60); }} placeholder="Nome, @ ou telefone" aria-label="Buscar pessoa" />
          <Segmented label="Quais conversas" className="flex [&>button]:flex-1 [&>button]:justify-center" value={view} onChange={setView} options={[['esperando', 'Esperando resposta', leads ? nWaiting : null], ['todas', 'Todas']]} />
          <div className="flex gap-3 text-[13px]" role="group" aria-label="Canal">{[['todos', 'Todos os canais'], ['whatsapp', 'WhatsApp'], ['instagram', 'Instagram']].map(([k, n]) => <button key={k} type="button" aria-pressed={canal === k} className={canal === k ? 'font-medium text-foreground' : 'text-muted-foreground hover:text-foreground'} onClick={() => setCanal(k)}>{n}</button>)}</div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          {error && <Notice>{error}</Notice>}
          {!leads && !error ? <div className="grid place-items-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div> : (
            <>
              {list.length === 0 && <Empty title={q ? 'Ninguém encontrado.' : 'Ninguém esperando resposta.'} />}
              {list.slice(0, limit).map((l) => (
                <button key={l.id} type="button" aria-current={l.id === id} onClick={() => open(l.id)} className={cn('block w-full rounded-lg px-3 py-2.5 text-left transition-colors', l.id === id ? 'bg-accent' : 'hover:bg-accent/60')}>
                  <span className="flex items-baseline justify-between gap-2"><span className="flex min-w-0 items-center gap-2"><span className="truncate text-sm font-medium">{nameOf(l)}</span>{waiting(l) && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="esperando resposta" />}</span><span className="shrink-0 text-xs tabular-nums text-muted-foreground">{lastOf(l) ? fmtDate(lastOf(l)) : ''}</span></span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">{[isWaLead(l) ? 'WhatsApp' : 'Instagram', l.specialty, isHoldingView ? clinicName(l.clinic_id) : l.city].filter(Boolean).join(' · ')}</span>
                </button>
              ))}
              {list.length > limit && <Button variant="ghost" className="mt-1 w-full" onClick={() => setLimit(limit + 60)}>Mostrar mais ({list.length - limit})</Button>}
            </>
          )}
        </div>
        {canConnect && <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">Você escreve aqui e envia pelo celular. <Link to="/integrations" className="font-medium text-foreground underline underline-offset-4">Conectar o WhatsApp da Meta</Link> para receber e enviar direto por esta tela.</p>}
      </aside>

      {!lead ? <div className="grid flex-1 place-items-center max-md:hidden"><Empty title="Escolha uma conversa">O histórico registrado na ficha aparece aqui, com as mensagens prontas para responder.</Empty></div> : (
        <section className="flex min-w-0 flex-1 flex-col" aria-label={`Conversa com ${nameOf(lead)}`}>
          <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3 md:px-6">
            <button type="button" className="md:hidden" aria-label="Voltar para a lista" onClick={() => open(null)}><ArrowLeft className="h-5 w-5" /></button>
            <div className="min-w-0 flex-1"><h2 className="truncate text-base font-semibold">{nameOf(lead)}</h2><p className="truncate text-xs text-muted-foreground">{[at && `${mods[at.module].name}, ${mods[at.module].byCol[at.col]?.nome}`, lead.specialty, lead.city, !wa && lead.accounts?.[0] && `conta ${accountsMap(cfg)[lead.accounts[0]] || `@${lead.accounts[0]}`}`].filter(Boolean).join(' · ')}</p></div>
            {!wa && igUrl(lead.handle) && <a className="hidden items-center gap-1 text-sm text-muted-foreground hover:text-foreground sm:inline-flex" href={igUrl(lead.handle)} target="_blank" rel="noreferrer">Perfil<ExternalLink className="h-3.5 w-3.5" /></a>}
            <Button size="sm" variant="outline" onClick={() => openLead(lead)}><UserRound className="mr-1.5 h-4 w-4" />Ficha</Button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-6">
            <div className="mx-auto flex max-w-3xl flex-col gap-2">
              {!touches && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />}
              {touches?.length === 0 && <Empty title="Nenhuma conversa registrada ainda." />}
              {touches?.map((t, i) => {
                const day = t.date !== touches[i - 1]?.date;
                return (
                  <React.Fragment key={t.id}>
                    {day && <p className="my-2 text-center text-xs text-muted-foreground">{t.date ? fmtDate(t.date) : 'Sem data'}</p>}
                    {isTalk(t) ? (
                      <div className={cn('max-w-[80%] rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed', IN.includes(t.type) ? 'self-start rounded-bl-md bg-muted' : 'self-end rounded-br-md bg-primary/15')}>
                        <p className="whitespace-pre-wrap break-words">{t.text || <span className="text-muted-foreground">{TOUCH_NAME[t.type] || t.type}, sem o texto registrado</span>}</p>
                        <p className="mt-1 text-[11px] text-muted-foreground">{[t.time, !IN.includes(t.type) && t.by_label, t.channel !== 'whatsapp' && t.type.startsWith('msg-') && TOUCH_NAME[t.type]].filter(Boolean).join(' · ')}</p>
                      </div>
                    ) : <p className="self-center text-center text-xs text-muted-foreground">{TOUCH_NAME[t.type] || t.type}{t.time ? `, ${t.time}` : ''}{t.text ? `: ${t.text}` : ''}</p>}
                  </React.Fragment>
                );
              })}
              <div ref={endRef} />
            </div>
          </div>
          <footer className="shrink-0 border-t border-border bg-card px-4 py-3 md:px-6">
            <div className="mx-auto max-w-3xl space-y-2">
              {err && <Notice>{err}</Notice>}
              {blocked ? <Notice tone="warning">Mentorado ou ex-aluno: não abordar por aqui.</Notice> : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <Segmented label="O que registrar" value={dir} onChange={setDir} options={[['out', 'Escrever'], ['in', 'Colar a resposta']]} />
                    {dir === 'out' && <select className="native-select w-auto min-w-0 max-w-[15rem] flex-1 sm:flex-none" value="" aria-label="Usar mensagem pronta" onChange={(e) => applyTemplate(e.target.value)}><option value="">Mensagem pronta</option>{options.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}
                    {dir === 'out' && !wa && <select className="native-select w-auto" value={type} aria-label="Etapa da mensagem" onChange={(e) => setType(e.target.value)}>{MSG_TYPES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}
                  </div>
                  <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} aria-label={dir === 'out' ? 'Sua mensagem' : 'Resposta da pessoa'} placeholder={dir === 'out' ? 'Escreva a mensagem' : 'Cole aqui o que a pessoa respondeu'} />
                  {issues.map((i) => <p key={i.msg} className={cn('text-xs', i.level === 'erro' ? 'text-destructive' : i.level === 'aviso' ? 'text-warning' : 'text-muted-foreground')}>{i.msg}</p>)}
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {dir === 'in' ? <Button disabled={busy || !text.trim()} onClick={() => save('in')}>Registrar resposta</Button> : opened ? (
                      <>
                        <span className="mr-auto text-sm">Enviou a mensagem?</span>
                        <Button variant="ghost" onClick={() => setOpened(false)}>Ainda não</Button>
                        <Button disabled={busy} onClick={() => save('out')}>Enviei, registrar</Button>
                      </>
                    ) : (
                      <>
                        <Button variant="ghost" disabled={busy || !text.trim() || stop} onClick={() => save('out')}><Copy className="mr-1.5 h-4 w-4" />Já enviei, só registrar</Button>
                        <Button disabled={busy || !text.trim() || stop || !url} onClick={send}><Send className="mr-1.5 h-4 w-4" />Abrir no {wa ? 'WhatsApp' : 'Instagram'}</Button>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          </footer>
        </section>
      )}
    </div>
  );
}
