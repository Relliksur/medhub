import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCheck, Copy, ExternalLink, Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { SEND_STATUS, sendBubbles, sortSends } from '@/lib/calls';
import { today, waUrl } from '@/lib/prospect';
import { fillTemplate, hasBlockingIssue, lintMessage } from '@/lib/prospect-templates';
import { errMsg, moveSend, openDay, patchDay, sentSend, whoOf } from '@/lib/prospect-actions';

const sel = 'native-select';
const TONE = { amber: 'bg-warning/10 text-warning', blue: 'bg-info/10 text-info', green: 'bg-success/10 text-success', red: 'bg-destructive/10 text-destructive', slate: 'bg-muted text-foreground/80' };
const TYPES = [['follow-bloco', 'Follow do bloco'], ['C1', 'C1 · confirmação'], ['L1', 'L1'], ['L3', 'L3'], ['L4', 'L4'], ['FI', 'Follow infinito'], ['cadencia', 'Cadência'], ['resposta', 'Resposta'], ['grupo', 'Grupo'], ['outro', 'Outro']];
const BLOCK_STATUS = [['pendente', 'Pendente'], ['feito', 'Feito'], ['nao-ligou', 'Não liguei'], ['sem-registro', 'Sem registro']];
const slug = (s) => String(s || 'x').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
const nowHm = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false });

export default function DiaryTab({ clinicId, cfg, templates = [] }) {
  const { user } = useAuth();
  const [day, setDay] = useState(today());
  const [doc, setDoc] = useState(undefined);
  const [calls, setCalls] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [cp, setCp] = useState('');
  const [newDone, setNewDone] = useState('');
  const [newWait, setNewWait] = useState('');

  const load = useCallback(async () => {
    try {
      const [d, c] = await Promise.all([
        base44.entities.DayLog.filter({ clinic_id: clinicId, day, kind: 'sdr' }, undefined, 1),
        base44.entities.CallLog.filter({ clinic_id: clinicId, date: day }, 'time', 300),
      ]);
      setDoc(d[0] || null); setCalls(c); setErr('');
      setCp(d[0]?.payload?.checkpoint?.fazendo || '');
    } catch (e) { setErr(errMsg(e)); setDoc(null); }
  }, [clinicId, day]);
  useEffect(() => { setDoc(undefined); load(); }, [load]);
  useEffect(() => {
    let t;
    const off = base44.entities.DayLog.subscribe(() => { clearTimeout(t); t = setTimeout(load, 1200); });
    return () => { off(); clearTimeout(t); };
  }, [load]);

  const p = doc?.payload || {};
  const envios = useMemo(() => sortSends(Object.entries(p.envios || {})), [p.envios]);
  const proposed = envios.filter(([, s]) => s.status === 'proposto');
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); await load(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); } };
  const patch = (mutate) => run(() => patchDay(doc.id, mutate));
  const copy = (txt) => navigator.clipboard?.writeText(txt).catch(() => {});

  if (doc === undefined) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground/70" />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input type="date" className="h-9 w-40" value={day} onChange={(e) => setDay(e.target.value)} />
        {!doc && <Button size="sm" disabled={busy} onClick={() => run(() => openDay(clinicId, day))}>Abrir o diário do dia</Button>}
        <p className="text-xs text-muted-foreground">O diário guarda o que está em andamento: envios para aprovar, blocos de ligação e pendências. Nada fica só na cabeça.</p>
      </div>
      {err && <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{err}</p>}
      {!doc ? <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground/70">Nenhum diário para este dia.</p> : (
        <>
          <section className="rounded-xl border border-border bg-card p-3">
            <h3 className="text-sm font-semibold text-foreground">Checkpoint</h3>
            <div className="mt-1 flex gap-2">
              <Input value={cp} onChange={(e) => setCp(e.target.value)} placeholder="O que está em andamento? (ex.: 17h: follows 3/6 enviados)" />
              <Button size="sm" variant="outline" disabled={busy} onClick={() => patch((x) => { x.checkpoint = { hora: nowHm(), fazendo: cp }; return x; })}>Salvar</Button>
            </div>
            {p.checkpoint?.hora && <p className="mt-1 text-xs text-muted-foreground">Última atualização às {p.checkpoint.hora}.</p>}
          </section>

          <section className="rounded-xl border border-border bg-card p-3">
            <h3 className="text-sm font-semibold text-foreground">Blocos de ligação</h3>
            <div className="mt-2 grid gap-2 md:grid-cols-3">
              {cfg.calls.blocks.map((b) => {
                const st = p.blocos?.[b.id] || {};
                const mine = calls.filter((c) => c.block === b.id);
                const yes = mine.filter((c) => c.result === 'atendeu').map((c) => c.name || c.wa);
                const no = mine.filter((c) => c.result === 'nao-atendeu');
                return (
                  <div key={b.id} className="rounded-lg border border-border p-2 text-sm">
                    <div className="flex items-center justify-between"><b>{b.label}</b>
                      <select className="h-8 rounded border border-input bg-background px-1 text-xs" value={st.status || 'pendente'} onChange={(e) => patch((x) => { x.blocos = { ...(x.blocos || {}), [b.id]: { ...(x.blocos?.[b.id] || {}), status: e.target.value } }; return x; })}>
                        {BLOCK_STATUS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></div>
                    <p className="mt-1 text-xs text-foreground/80">Atenderam: {yes.length ? yes.join(', ') : '—'}</p>
                    <p className="text-xs text-foreground/80">Não atenderam: {no.length ? no.map((c) => c.name || c.wa).join(', ') : '—'}</p>
                    <p className="text-xs text-muted-foreground">Follows: {no.length === 0 ? '—' : no.every((c) => c.follow_sent || !c.follow_pending) ? 'enviados' : `${no.filter((c) => c.follow_pending && !c.follow_sent).length} pendente(s)`}</p>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-xl border border-border bg-card p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">Envios <span className="font-normal text-muted-foreground/70">· {envios.length}</span></h3>
              <div className="flex gap-2">
                {proposed.length > 0 && <Button size="sm" disabled={busy} onClick={() => run(async () => { for (const [k] of proposed) await moveSend({ dayId: doc.id, key: k, to: 'aprovado', user }); })}><CheckCheck className="mr-1 h-4 w-4" />Aprovar todas ({proposed.length})</Button>}
                <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus className="mr-1 h-4 w-4" />Novo envio</Button>
              </div>
            </div>
            {envios.length === 0 ? <p className="mt-2 text-sm text-muted-foreground/70">Nenhum envio no diário. Mensagens propostas aparecem aqui para aprovação.</p> : (
              <ul className="mt-2 divide-y divide-border">
                {envios.map(([key, s]) => {
                  const st = SEND_STATUS[s.status] || { nome: s.status, tone: 'slate' };
                  const wa = waUrl(s.wa);
                  const bs = sendBubbles(s.texto);
                  const mv = (to, nota) => run(() => moveSend({ dayId: doc.id, key, to, user, nota }));
                  return (
                    <li key={key} className="py-2">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className={`rounded px-1.5 py-0.5 text-[11px] ${TONE[st.tone]}`}>{st.nome}</span>
                        <b className="text-foreground">{s.nome}</b><span className="text-xs text-muted-foreground">{s.tipo}{s.previsto ? ` · ${s.previsto}` : ''}</span>
                        <span className="ml-auto flex flex-wrap gap-1">
                          {s.status === 'proposto' && <><Button size="sm" disabled={busy} onClick={() => mv('aprovado')}>Aprovar</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => mv('cancelado')}>Cancelar</Button></>}
                          {(s.status === 'aprovado' || s.status === 'enviando') && <>
                            {wa && <a className="inline-flex h-8 items-center rounded-md border border-border bg-card px-2 text-xs hover:bg-muted/60" href={`${wa}?text=${encodeURIComponent(bs[0] || '')}`} target="_blank" rel="noreferrer"><ExternalLink className="mr-1 h-3 w-3" />WhatsApp</a>}
                            <Button size="sm" variant="outline" onClick={() => copy(bs.join('\n'))}><Copy className="mr-1 h-3 w-3" />Copiar</Button>
                            <Button size="sm" disabled={busy} onClick={() => run(() => sentSend({ clinicId, dayId: doc.id, key, send: s, via: 'enviado', user }))}>Enviei</Button>
                            <Button size="sm" variant="outline" disabled={busy} onClick={() => mv('falhou-celular')}>Falhou</Button>
                            <Button size="sm" variant="ghost" disabled={busy} onClick={() => mv('pulado', 'Lead ou equipe falou depois da aprovação')}>Pular</Button></>}
                          {s.status === 'falhou-celular' && <><Button size="sm" variant="outline" onClick={() => copy(bs.join('\n'))}><Copy className="mr-1 h-3 w-3" />Copiar</Button><Button size="sm" disabled={busy} onClick={() => run(() => sentSend({ clinicId, dayId: doc.id, key, send: s, via: 'enviado-pelo-celular', user }))}>Mandei do celular</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => mv('cancelado')}>Cancelar</Button></>}
                        </span>
                      </div>
                      <div className="mt-1 space-y-0.5 pl-1">{bs.map((b, i) => <div key={i} className="max-w-xl rounded-2xl rounded-tl-sm bg-muted/60 px-3 py-1 text-sm text-foreground">{b}</div>)}</div>
                      {(s.aprovadoPor || s.nota) && <p className="mt-0.5 text-[11px] text-muted-foreground/70">{s.aprovadoPor ? `aprovado por ${s.aprovadoPor} às ${s.aprovadoEm}` : ''}{s.nota ? ` · ${s.nota}` : ''}</p>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <div className="grid gap-3 md:grid-cols-2">
            <section className="rounded-xl border border-border bg-card p-3">
              <h3 className="text-sm font-semibold text-foreground">Aguardando decisão</h3>
              <ul className="mt-1 space-y-1">{Object.entries(p.aguardandoRubens || {}).map(([k, w]) => <li key={k} className="flex items-start justify-between gap-2 text-sm"><span>{w.texto}<span className="text-[11px] text-muted-foreground/70"> · desde {w.desde}</span></span><button aria-label="Resolvido" className="text-muted-foreground/70 hover:text-destructive" onClick={() => patch((x) => { delete x.aguardandoRubens[k]; return x; })}><Trash2 className="h-4 w-4" /></button></li>)}</ul>
              <div className="mt-2 flex gap-2"><Input value={newWait} onChange={(e) => setNewWait(e.target.value)} placeholder="Ex.: confirmar horário da Dra. Ana" /><Button size="sm" variant="outline" disabled={!newWait.trim() || busy} onClick={() => { const t = newWait.trim(); setNewWait(''); patch((x) => { x.aguardandoRubens = { ...(x.aguardandoRubens || {}), [`w${Date.now()}`]: { texto: t, desde: nowHm() } }; return x; }); }}>Adicionar</Button></div>
            </section>
            <section className="rounded-xl border border-border bg-card p-3">
              <h3 className="text-sm font-semibold text-foreground">Feito hoje</h3>
              <ul className="mt-1 space-y-0.5 text-sm text-foreground/80">{(p.feito || []).map((f, i) => <li key={i}><span className="text-xs text-muted-foreground/70">{f.hora}</span> {f.texto}</li>)}</ul>
              <div className="mt-2 flex gap-2"><Input value={newDone} onChange={(e) => setNewDone(e.target.value)} placeholder="O que foi feito" /><Button size="sm" variant="outline" disabled={!newDone.trim() || busy} onClick={() => { const t = newDone.trim(); setNewDone(''); patch((x) => { x.feito = [...(x.feito || []), { hora: nowHm(), texto: t }]; return x; }); }}>Registrar</Button></div>
            </section>
          </div>
        </>
      )}
      {adding && doc && <NewSend cfg={cfg} templates={templates} onClose={() => setAdding(false)} onSave={(s) => run(async () => {
        const key = `${slug(s.nome)}-${s.tipo}-${(s.previsto || nowHm()).replace(':', '')}`;
        await patchDay(doc.id, (x) => { x.envios = { ...(x.envios || {}), [key]: { ...s, status: 'proposto', por: whoOf(user).label, quando: nowHm() } }; return x; });
        setAdding(false);
      })} />}
    </div>
  );
}

function NewSend({ cfg, templates, onClose, onSave }) {
  const [f, setF] = useState({ nome: '', wa: '', tipo: 'follow-bloco', previsto: '', texto: '' });
  const [err, setErr] = useState('');
  const issues = useMemo(() => (f.texto ? lintMessage(f.texto, { channel: 'whatsapp' }) : []), [f.texto]);
  const tpls = templates.filter((t) => t.kind === 'msg' && t.channel === 'whatsapp' && t.active !== false);
  const submit = () => {
    setErr('');
    if (!f.nome.trim()) return setErr('Informe o nome.');
    if (!f.texto.trim()) return setErr('Escreva a mensagem.');
    if (hasBlockingIssue(issues)) return setErr('A mensagem quebra uma regra (veja em vermelho).');
    onSave({ ...f, nome: f.nome.trim() });
  };
  return (
    <section className="rounded-xl border border-border bg-card p-3">
      <h3 className="text-sm font-semibold text-foreground">Novo envio (entra como “proposto”)</h3>
      <div className="mt-2 grid gap-2 md:grid-cols-4">
        <label className="text-xs text-muted-foreground">Nome<Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></label>
        <label className="text-xs text-muted-foreground">WhatsApp<Input value={f.wa} onChange={(e) => setF({ ...f, wa: e.target.value })} /></label>
        <label className="text-xs text-muted-foreground">Tipo<select className={sel} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>{TYPES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        <label className="text-xs text-muted-foreground">Horário previsto<Input type="time" value={f.previsto} onChange={(e) => setF({ ...f, previsto: e.target.value })} /></label>
        <label className="text-xs text-muted-foreground md:col-span-4">Mensagem padrão
          <select className={sel} value="" onChange={(e) => { const t = tpls.find((x) => x.id === e.target.value); if (t) setF({ ...f, texto: fillTemplate(t.body, { nome: f.nome.replace(/^Dra?\.?\s*/i, '').split(' ')[0], rubens: cfg.company.voice.split(',')[0] }).text }); }}><option value="">Escolher…</option>{tpls.map((t) => <option key={t.id} value={t.id}>{t.code} · {t.name}</option>)}</select></label>
        <label className="text-xs text-muted-foreground md:col-span-4">Texto (“ / ” separa os balões)<Textarea rows={3} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} /></label>
      </div>
      {issues.length > 0 && <ul className="mt-1 text-xs">{issues.map((i, n) => <li key={n} className={i.level === 'erro' ? 'text-destructive' : i.level === 'aviso' ? 'text-warning' : 'text-muted-foreground'}>• {i.msg}</li>)}</ul>}
      {err && <p className="mt-1 text-sm text-destructive">{err}</p>}
      <div className="mt-2 flex gap-2"><Button size="sm" onClick={submit}>Adicionar</Button><Button size="sm" variant="outline" onClick={onClose}>Cancelar</Button></div>
    </section>
  );
}
