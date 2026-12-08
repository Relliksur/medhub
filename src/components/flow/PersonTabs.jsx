import React, { useEffect, useState } from 'react';
import { Download, Loader2, Paperclip } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { base44 } from '@/api/base44Client';
import Md from '@/components/prospect/Md';
import { placement } from '@/lib/flow';
import { PHASE, TOUCH_NAME, fmtDate, igUrl, today, waUrl } from '@/lib/prospect';
import { SDR_STAGE } from '@/lib/sdr';

const sel = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';
const errMsg = (e) => e?.response?.data?.message || e?.message || 'Erro inesperado';
const H = ({ children }) => <h4 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-muted-foreground first:mt-0">{children}</h4>;
const Empty = ({ children }) => <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">{children}</p>;

/** Grava dentro de sdr_extra (campo livre da ficha) sem apagar o que outros módulos guardaram lá. */
async function saveExtra(l, patch, more = {}) {
  await base44.entities.ProspectLead.update(l.id, { sdr_extra: { ...(l.sdr_extra || {}), ...patch }, ...more });
}

function useSave(l, ctx) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const run = async (fn) => {
    setSaving(true); setError('');
    try { await fn(); await ctx.reload(); ctx.onChanged?.(); } catch (e) { setError(errMsg(e)); } finally { setSaving(false); }
  };
  return { saving, error, run };
}

const Err = ({ error }) => (error ? <p className="mt-2 rounded-md bg-destructive/10 p-2 text-sm text-destructive">{error}</p> : null);

/** Visão geral: onde a pessoa está no fluxo e o que se sabe dela (vem das fichas de todos os módulos). */
function OverviewTab({ l, lic, mods }) {
  const at = placement(l, lic);
  const here = at ? `${mods[at.module].name} · ${mods[at.module].byCol[at.col].nome}` : 'Fora do funil';
  const form = l.sdr_form && typeof l.sdr_form === 'object' ? Object.entries(l.sdr_form).filter(([, v]) => v != null && v !== '') : [];
  const ig = igUrl(l.handle), wa = waUrl(l.sdr_phone || l.whatsapp);
  const deal = l.sdr_extra?.deal;
  return (
    <div>
      <H>Onde está agora</H>
      <p className="text-sm font-medium">{here}</p>
      <p className="text-xs text-muted-foreground">{[l.specialty, l.city].filter(Boolean).join(' · ') || 'Especialidade e cidade não informadas'}</p>
      <div className="mt-2 flex flex-wrap gap-3 text-sm">
        {ig && <a className="text-primary hover:underline" href={ig} target="_blank" rel="noreferrer">@{l.handle}</a>}
        {wa && <a className="text-primary hover:underline" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
        {l.sdr_phone && <span className="text-muted-foreground">{l.sdr_phone}</span>}
      </div>
      <H>Percurso</H>
      <ul className="space-y-1 text-sm">
        <li><b>Social:</b> {PHASE[l.phase]?.nome || '—'}{l.validated_at ? ` · validado em ${fmtDate(l.validated_at)}` : ''}</li>
        {l.sdr_stage && <li><b>Atendimento:</b> {SDR_STAGE[l.sdr_stage]?.nome || l.sdr_stage}{l.sdr_entry_date ? ` · entrou em ${fmtDate(l.sdr_entry_date)}` : ''}{l.sdr_meeting_date ? ` · reunião ${fmtDate(l.sdr_meeting_date)}` : ''}</li>}
        {deal && <li><b>Vendas:</b> {deal.value ? `R$ ${Number(deal.value).toLocaleString('pt-BR')}` : 'sem valor'}{deal.status ? ` · ${deal.status}` : ''}</li>}
      </ul>
      {form.length > 0 && (<><H>Formulário de entrada</H><dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">{form.map(([k, v]) => <React.Fragment key={k}><dt className="text-muted-foreground">{k}</dt><dd>{String(v)}</dd></React.Fragment>)}</dl></>)}
      {l.sdr_notes && (<><H>Notas do atendimento</H><p className="whitespace-pre-wrap text-sm">{l.sdr_notes}</p></>)}
      {l.notes && (<><H>Notas</H><p className="whitespace-pre-wrap text-sm">{l.notes}</p></>)}
    </div>
  );
}

/** Atendimento: contexto da ligação e o roteiro (o mesmo da fila de ligações). */
function CallTab({ l, ctx }) {
  const [item, setItem] = useState(undefined);
  const [notes, setNotes] = useState(l.sdr_notes || '');
  const { saving, error, run } = useSave(l, ctx);
  useEffect(() => {
    let off = false;
    base44.entities.CallQueueItem.filter({ lead_id: l.id }, undefined, 1).then((r) => { if (!off) setItem(r[0] || null); }).catch(() => { if (!off) setItem(null); });
    return () => { off = true; };
  }, [l.id]);
  const sections = item?.script?.secoes || item?.script?.sections || [];
  return (
    <div>
      <H>Contexto para a ligação</H>
      {item === undefined ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : item?.info ? <Md text={item.info} /> : <Empty>Ainda não há ficha de ligação para esta pessoa. Em “Prospecção”, use “Pôr na fila de ligações”.</Empty>}
      {sections.length > 0 && (<><H>Roteiro</H><div className="space-y-2">{sections.map((s, i) => <details key={i} className="rounded-lg border border-border p-2" open={i === 0}><summary className="cursor-pointer text-sm font-medium">{s.t}</summary><Md text={s.x} className="mt-1" /></details>)}</div></>)}
      {item?.msg && (<><H>Mensagem se não atender</H><p className="rounded-lg bg-muted p-2 text-sm">{item.msg}</p></>)}
      <H>Notas do atendimento</H>
      <Textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="O que ficou combinado, objeções, quem decide…" />
      <Button className="mt-2" size="sm" disabled={saving || notes === (l.sdr_notes || '')} onClick={() => run(() => base44.entities.ProspectLead.update(l.id, { sdr_notes: notes || null }))}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar notas'}</Button>
      <Err error={error} />
    </div>
  );
}

const DEAL_STATUS = ['Proposta a enviar', 'Proposta enviada', 'Em negociação', 'Contrato enviado', 'Assinado', 'Pago'];

/** Vendas: negociação e valores desta pessoa. */
function DealTab({ l, ctx }) {
  const d = l.sdr_extra?.deal || {};
  const [f, setF] = useState({ product: l.sdr_product || '', value: d.value ?? '', payment: d.payment || '', installments: d.installments ?? '', status: d.status || '', signed_at: d.signed_at || '', notes: d.notes || '' });
  const { saving, error, run } = useSave(l, ctx);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = () => run(() => saveExtra(l, { deal: { value: f.value === '' ? null : Number(f.value), payment: f.payment || null, installments: f.installments === '' ? null : Number(f.installments), status: f.status || null, signed_at: f.signed_at || null, notes: f.notes || null } }, { sdr_product: f.product || null }));
  return (
    <div>
      <H>Negociação comercial</H>
      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2 text-xs text-muted-foreground">Produto<Input value={f.product} onChange={set('product')} /></label>
        <label className="text-xs text-muted-foreground">Valor (R$)<Input type="number" min="0" step="0.01" value={f.value} onChange={set('value')} /></label>
        <label className="text-xs text-muted-foreground">Parcelas<Input type="number" min="1" value={f.installments} onChange={set('installments')} /></label>
        <label className="text-xs text-muted-foreground">Forma de pagamento<Input value={f.payment} onChange={set('payment')} placeholder="Pix, cartão, boleto…" /></label>
        <label className="text-xs text-muted-foreground">Assinatura<Input type="date" value={f.signed_at} onChange={set('signed_at')} /></label>
        <label className="col-span-2 text-xs text-muted-foreground">Situação
          <select className={sel} value={f.status} onChange={set('status')}><option value="">—</option>{DEAL_STATUS.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="col-span-2 text-xs text-muted-foreground">Notas da negociação<Textarea rows={4} value={f.notes} onChange={set('notes')} /></label>
      </div>
      <Button className="mt-3" size="sm" onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar negociação'}</Button>
      <Err error={error} />
    </div>
  );
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Relatório do cliente (HTML para imprimir ou salvar em PDF): tudo o que a ficha reúne até hoje. */
export async function buildReport(l) {
  const touches = await base44.entities.ProspectTouch.filter({ lead_id: l.id }, '-date', 1000).catch(() => []);
  const care = l.sdr_extra?.care?.entries || [];
  const d = l.sdr_extra?.deal || {};
  const row = (k, v) => (v ? `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>` : '');
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório · ${esc(l.full_name || l.name || l.id)}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;max-width:780px;margin:24px auto;padding:0 16px;color:#15212B}h1{font-size:22px}h2{font-size:15px;margin-top:24px;border-bottom:1px solid #ccd;padding-bottom:4px}table{border-collapse:collapse;width:100%}th{text-align:left;width:34%;color:#5a6a76;font-weight:500;padding:3px 8px 3px 0;vertical-align:top}td{padding:3px 0}li{margin:4px 0}small{color:#5a6a76}</style></head><body>
<h1>${esc(l.full_name || l.name || l.id)}</h1><small>Gerado em ${fmtDate(today())}</small>
<h2>Dados</h2><table>${row('Especialidade', l.specialty)}${row('Cidade', l.city)}${row('Instagram', l.handle && '@' + l.handle)}${row('Telefone', l.sdr_phone || l.whatsapp)}${row('Origem', l.sdr_origin)}</table>
<h2>Negociação</h2><table>${row('Produto', l.sdr_product)}${row('Valor', d.value && 'R$ ' + Number(d.value).toLocaleString('pt-BR'))}${row('Pagamento', d.payment)}${row('Parcelas', d.installments)}${row('Situação', d.status)}${row('Assinatura', d.signed_at && fmtDate(d.signed_at))}${row('Notas', d.notes)}</table>
<h2>Prontuário (${care.length})</h2>${care.length ? '<ul>' + care.map((e) => `<li><b>${fmtDate(e.date)}</b> · ${esc(e.text)}</li>`).join('') + '</ul>' : '<p>Sem registros.</p>'}
<h2>Histórico de contatos (${touches.length})</h2>${touches.length ? '<ul>' + touches.map((t) => `<li><b>${fmtDate(t.date)}</b> · ${esc(TOUCH_NAME[t.type] || t.type)}${t.text ? ' · ' + esc(t.text) : ''}</li>`).join('') + '</ul>' : '<p>Sem contatos registrados.</p>'}
</body></html>`;
  return html;
}

/** Pós-vendas: prontuário ao longo do tempo, anexos e relatório. */
function CareTab({ l, ctx }) {
  const entries = l.sdr_extra?.care?.entries || [];
  const [text, setText] = useState('');
  const [date, setDate] = useState(today());
  const { saving, error, run } = useSave(l, ctx);
  const add = () => text.trim() && run(async () => { await saveExtra(l, { care: { ...(l.sdr_extra?.care || {}), entries: [{ date, text: text.trim() }, ...entries] } }); setText(''); });
  const exportReport = async () => {
    const html = await buildReport(l);
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `relatorio-${(l.handle || l.id).toString().slice(0, 40)}.html`; a.click(); URL.revokeObjectURL(url);
  };
  return (
    <div>
      <H>Prontuário</H>
      <div className="grid grid-cols-[8.5rem_1fr] gap-2"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Data" /><Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Registro do acompanhamento" onKeyDown={(e) => e.key === 'Enter' && add()} /></div>
      <Button className="mt-2" size="sm" onClick={add} disabled={saving || !text.trim()}>Adicionar registro</Button>
      <Err error={error} />
      {entries.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Nenhum registro ainda.</p> : (
        <ol className="mt-3 space-y-2 border-l-2 border-border pl-3">{entries.map((e, i) => <li key={i}><div className="text-[11px] text-muted-foreground">{fmtDate(e.date)}</div><div className="whitespace-pre-wrap text-sm">{e.text}</div></li>)}</ol>
      )}
      <H>Exames e anexos</H>
      <Empty><Paperclip className="mr-1 inline h-4 w-4" />O envio de arquivos (exames, laudos, contratos) entra quando o armazenamento de arquivos for ativado. Isso cria um recurso com custo próprio na Cloudflare, então será combinado antes.</Empty>
      <H>Relatório</H>
      <p className="mb-2 text-sm text-muted-foreground">Reúne dados, negociação, prontuário e histórico de contatos em um documento que você imprime ou salva em PDF.</p>
      <Button size="sm" variant="outline" onClick={exportReport}><Download className="mr-1 h-4 w-4" />Baixar relatório</Button>
    </div>
  );
}

/** Abas da ficha: só aparecem as dos módulos contratados; “Prospecção” é o corpo que já existia. */
export function personTabs({ lic, mods }) {
  const tabs = [{ id: 'visao', label: 'Visão geral', render: (l) => <OverviewTab l={l} lic={lic} mods={mods} /> }];
  if (lic.social !== false) tabs.push({ id: 'social', label: mods.social.name, main: true });
  if (lic.atendimento !== false) tabs.push({ id: 'atendimento', label: mods.atendimento.name, render: (l, ctx) => <CallTab l={l} ctx={ctx} /> });
  if (lic.vendas !== false) tabs.push({ id: 'vendas', label: mods.vendas.name, render: (l, ctx) => <DealTab l={l} ctx={ctx} /> });
  if (lic.pos !== false) tabs.push({ id: 'pos', label: mods.pos.name, render: (l, ctx) => <CareTab l={l} ctx={ctx} /> });
  if (!tabs.some((t) => t.main)) tabs.push({ id: 'social', label: 'Histórico', main: true });
  return tabs;
}

