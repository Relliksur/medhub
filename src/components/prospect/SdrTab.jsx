import React, { useMemo, useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { base44 } from '@/api/base44Client';
import { fmtDate, today, waUrl } from '@/lib/prospect';
import { SDR_STAGES, SDR_STAGE, jpMetrics, sdrNext, stageCounts } from '@/lib/sdr';
import { errMsg } from '@/lib/prospect-actions';

const LIMIT = 25;
const KIND = { resp: ['Responder agora', 'bg-emerald-50 border-emerald-200'], reuniao: ['Reuniões', 'bg-sky-50 border-sky-200'], novo: ['Leads novos (primeiro contato)', 'bg-amber-50 border-amber-200'], cad: ['Cadência vencida', 'bg-rose-50 border-rose-200'], fi: ['Follow infinito vencido', 'bg-slate-50 border-slate-200'] };
const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
const nm = (l) => l.full_name || l.name || l.handle || l.sdr_phone || '(sem nome)';

export default function SdrTab({ leads, cfg, onOpen, onChanged }) {
  const sdrLeads = useMemo(() => leads.filter((l) => l.sdr_stage), [leads]);
  return (
    <Tabs defaultValue="hoje">
      <TabsList><TabsTrigger value="hoje">Hoje</TabsTrigger><TabsTrigger value="funil">Funil SDR</TabsTrigger><TabsTrigger value="jp">Metas e JP</TabsTrigger></TabsList>
      <TabsContent value="hoje"><SdrToday leads={sdrLeads} onOpen={onOpen} /></TabsContent>
      <TabsContent value="funil"><SdrFunnel leads={sdrLeads} onOpen={onOpen} onChanged={onChanged} /></TabsContent>
      <TabsContent value="jp"><Jp leads={sdrLeads} cfg={cfg} /></TabsContent>
    </Tabs>
  );
}

function Row({ l, s, onOpen }) {
  const wa = waUrl(l.sdr_phone || l.whatsapp);
  return (
    <li className="flex items-center justify-between gap-2 p-2 text-sm">
      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen(l)}>
        <div className="truncate font-medium text-slate-900">{nm(l)} <span className="text-[11px] font-normal text-slate-400">{SDR_STAGE[l.sdr_stage]?.nome}{l.sdr_score ? ` · score ${l.sdr_score}` : ''}</span></div>
        <div className="truncate text-xs text-slate-500">{s.action} · {fmtDate(s.due)}</div>
      </button>
      {wa && <a className="shrink-0 text-xs text-emerald-700 hover:underline" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
    </li>
  );
}

function SdrToday({ leads, onOpen }) {
  const hoje = today();
  const b = useMemo(() => {
    const out = { resp: [], reuniao: [], novo: [], cad: [], fi: [] };
    for (const l of leads) { const s = sdrNext(l, hoje); if (s) out[s.kind].push({ l, s }); }
    for (const k of Object.keys(out)) out[k].sort((x, y) => x.s.due.localeCompare(y.s.due));
    return out;
  }, [leads, hoje]);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {Object.keys(KIND).map((k) => <div key={k} className={`rounded-xl border p-3 ${KIND[k][1]}`}><div className="text-2xl font-bold text-slate-900">{b[k].length}</div><div className="text-xs text-slate-600">{KIND[k][0]}</div></div>)}
      </div>
      {Object.keys(KIND).map((k) => b[k].length > 0 && (
        <section key={k}>
          <h3 className="text-sm font-semibold text-slate-800">{KIND[k][0]} <span className="font-normal text-slate-400">· {b[k].length}</span></h3>
          <ul className="mt-1 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">{b[k].slice(0, LIMIT).map(({ l, s }) => <Row key={l.id} l={l} s={s} onOpen={onOpen} />)}</ul>
          {b[k].length > LIMIT && <p className="mt-1 text-xs text-slate-400">Mostrando {LIMIT} de {b[k].length} (os mais antigos primeiro).</p>}
        </section>
      ))}
      {Object.values(b).every((x) => x.length === 0) && <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-400">Nada vencido no SDR hoje.</p>}
    </div>
  );
}

function SdrFunnel({ leads, onOpen, onChanged }) {
  const [stage, setStage] = useState('');
  const [err, setErr] = useState('');
  const counts = useMemo(() => stageCounts(leads), [leads]);
  const list = useMemo(() => leads.filter((l) => !stage || l.sdr_stage === stage).sort((a, b) => (b.sdr_last_speech_date || '').localeCompare(a.sdr_last_speech_date || '')).slice(0, 200), [leads, stage]);
  const move = async (l, to) => { setErr(''); try { await base44.entities.ProspectLead.update(l.id, { sdr_stage: to }); await onChanged?.(); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setStage('')} className={`rounded-full border px-3 py-1 text-xs ${!stage ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white'}`}>Todos ({leads.length})</button>
        {SDR_STAGES.map((s) => <button key={s.id} type="button" onClick={() => setStage(s.id)} className={`rounded-full border px-3 py-1 text-xs ${stage === s.id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white'}`}>{s.nome} ({counts[s.id]})</button>)}
      </div>
      {err && <p className="text-sm text-rose-600">{err}</p>}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2">Lead</th><th className="px-3 py-2">Origem</th><th className="px-3 py-2">Score</th><th className="px-3 py-2">Quem conduz</th><th className="px-3 py-2">Próximo</th><th className="px-3 py-2">Estágio</th></tr></thead>
          <tbody>{list.map((l) => (
            <tr key={l.id} className="border-t border-slate-100">
              <td className="px-3 py-1.5"><button type="button" className="text-left font-medium text-slate-900 hover:underline" onClick={() => onOpen(l)}>{nm(l)}</button></td>
              <td className="px-3 py-1.5 text-slate-600">{l.sdr_origin || '—'}</td><td className="px-3 py-1.5">{l.sdr_score || '—'}</td><td className="px-3 py-1.5 text-slate-600">{l.sdr_closer ? l.sdr_closer.split(' (')[0] : '—'}</td>
              <td className="px-3 py-1.5 text-slate-600">{l.sdr_meeting_date ? `reunião ${fmtDate(l.sdr_meeting_date)}` : l.sdr_next_date ? fmtDate(l.sdr_next_date) : '—'}</td>
              <td className="px-3 py-1.5"><select className="h-8 rounded border border-input bg-background px-1 text-xs" value={l.sdr_stage} onChange={(e) => move(l, e.target.value)}>{SDR_STAGES.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></td>
            </tr>))}</tbody>
        </table>
      </div>
      {leads.length > list.length && <p className="text-xs text-slate-400">Mostrando {list.length} de {leads.length}.</p>}
    </div>
  );
}

function Jp({ leads, cfg }) {
  const m = useMemo(() => jpMetrics(leads, cfg), [leads, cfg]);
  const tile = (label, v, sub) => <div className="rounded-xl border border-slate-200 bg-white p-3"><div className="text-2xl font-bold text-slate-900">{v}</div><div className="text-xs text-slate-600">{label}</div>{sub && <div className="text-[11px] text-slate-400">{sub}</div>}</div>;
  const [lo, hi] = cfg.sdr.attendance_goal || [0.5, 0.7];
  return (
    <div className="flex flex-col gap-4">
      {m.total === 0 ? <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-400">Nenhum lead de formulário (JP) no SDR ainda. Os leads com origem “jp-…” aparecem aqui.</p> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {tile('Leads do formulário', m.total, `${m.agendados} agendados · ${m.parciais} parciais`)}
            {tile('MQL', m.mql, `acima de ${cfg.sdr.bands.find((b) => b.mql)?.min ?? 70} mil`)}
            {tile('Aproveitáveis (fora do MQL)', m.aproveitaveis)}
            {tile('Sem faixa informada', m.semFaixa)}
            {tile('Contatados', m.contatados, pct(m.total ? m.contatados / m.total : null) + ' dos leads')}
            {tile('Responderam', m.responderam, pct(m.contatados ? m.responderam / m.contatados : null) + ' dos contatados')}
            {tile('Reuniões marcadas', m.reunioes)}
            {tile('Comparecimento', pct(m.comparecimento), `${m.compareceram} de ${m.vencidas} vencidas · meta ${Math.round(lo * 100)}–${Math.round(hi * 100)}%`)}
          </div>
          <section className="rounded-xl border border-slate-200 bg-white p-3">
            <h3 className="text-sm font-semibold text-slate-800">Faixas de faturamento</h3>
            <ul className="mt-1 space-y-1 text-sm">{cfg.sdr.bands.map((b) => <li key={b.id} className="flex items-center gap-2"><span className="w-44 text-slate-600">{b.label}</span><span className="h-2 rounded bg-slate-800" style={{ width: `${Math.max(2, (m.bands[b.id] / Math.max(1, m.total)) * 100)}%`, maxWidth: '60%' }} /><b>{m.bands[b.id]}</b><span className="text-xs text-slate-400">{b.mql ? 'MQL' : b.usable ? 'aproveitável' : 'não aproveitável'}{b.closer ? ` · ${b.closer}` : ''}</span></li>)}</ul>
          </section>
        </>
      )}
      <p className="text-xs text-slate-500">Quem não responde nada antes da reunião quase nunca comparece: valide o Instagram/CRM de todo MQL e ligue antes de marcar. Comparecimento só conta reuniões já vencidas.</p>
    </div>
  );
}
