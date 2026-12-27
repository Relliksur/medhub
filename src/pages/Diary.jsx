import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useClinic } from '@/lib/ClinicContext';
import { useProspectConfig } from '@/lib/useProspectConfig';
import { SEND_STATUS, sendBubbles } from '@/lib/calls';
import { humanize, readDiary } from '@/lib/diary';
import { errMsg } from '@/lib/prospect-actions';
import { Empty, Notice, PageHeader, Segmented } from '@/components/shell/Page';
import DiaryTab from '@/components/prospect/DiaryTab';
import { cn } from '@/lib/utils';

const NAMES = { diario: 'Diário', verificacoes: 'Verificações', campanhas: 'Campanhas', respostas: 'Leituras de respostas', jp: 'Formulários', controle: 'Controle' };
const longDate = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }) : humanize(d));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Corpo de um dia do diário. Usado também no Início, em versão curta. */
export function DiaryDoc({ data }) {
  const { messages, entries } = useMemo(() => readDiary(data), [data]);
  const quiet = entries.filter((e) => e.quiet);
  const loud = entries.filter((e) => !e.quiet);
  return (
    <div className="space-y-8">
      {loud.length > 0 && (
        <ol className="space-y-6">
          {loud.map((e) => (
            <li key={e.key} className="grid gap-x-5 sm:grid-cols-[3.5rem_1fr]">
              <span className="pt-0.5 text-xs tabular-nums text-muted-foreground">{e.time}</span>
              <div className="min-w-0"><h3 className="text-sm font-semibold">{e.title}</h3>
                <dl className="mt-1 space-y-1">{e.lines.map((l, i) => <div key={i} className="max-w-[72ch] text-sm leading-relaxed" style={{ paddingLeft: `${l.depth * 0.9}rem` }}>{l.label && <dt className="inline text-muted-foreground">{l.label}{l.text ? ': ' : ''}</dt>}<dd className="inline whitespace-pre-wrap break-words">{l.text}</dd></div>)}</dl></div>
            </li>
          ))}
        </ol>
      )}
      {messages.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold">Mensagens do dia ({messages.length})</h3>
          <ul className="mt-3 space-y-4">
            {messages.map((m) => (
              <li key={m.id}><p className="text-sm"><span className="font-medium">{m.name}</span> <span className="text-xs text-muted-foreground">{[SEND_STATUS[m.status]?.nome || m.status, m.when].filter(Boolean).join(', ')}</span></p>
                <div className="mt-1.5 max-w-[62ch] space-y-1.5">{sendBubbles(m.text).map((b, i) => <p key={i} className="w-fit whitespace-pre-wrap rounded-2xl rounded-bl-md bg-muted px-3.5 py-2 text-sm">{b}</p>)}</div></li>
            ))}
          </ul>
        </section>
      )}
      {quiet.length > 0 && <p className="text-xs text-muted-foreground">{quiet.length} {quiet.length === 1 ? 'verificação sem novidade' : 'verificações sem novidade'}: {quiet.map((e) => e.time).filter(Boolean).join(', ')}.</p>}
      {!loud.length && !messages.length && !quiet.length && <Empty title="Este registro está vazio." />}
    </div>
  );
}

export default function Diary() {
  const { selectedClinicId, scopeIds, isHoldingView, clinicName } = useClinic();
  const conf = useProspectConfig(selectedClinicId);
  const [params, setParams] = useSearchParams();
  const [docs, setDocs] = useState(null);
  const [err, setErr] = useState('');
  const col = params.get('ver') || 'diario';
  const scopeKey = scopeIds.join(',');
  useEffect(() => {
    if (!scopeKey) return;
    setDocs(null);
    base44.entities.OpsNote.filter({ clinic_id: { $in: scopeKey.split(',') } }, '-updated_date', 500).then((r) => { setDocs(r); setErr(''); }).catch((e) => { setErr(errMsg(e)); setDocs([]); });
  }, [scopeKey]);

  if (!selectedClinicId) return <div className="page"><Empty title="Escolha uma empresa para ver o diário." /></div>;
  const cols = [...new Set((docs || []).map((d) => d.collection))].sort((a, b) => (b === 'diario') - (a === 'diario') || a.localeCompare(b));
  const list = (docs || []).filter((d) => d.collection === col).sort((a, b) => b.doc_id.localeCompare(a.doc_id));
  const cur = list.find((d) => d.id === params.get('dia')) || list[0];
  const go = (patch) => setParams({ ...(col !== 'diario' ? { ver: col } : {}), ...patch }, { replace: true });
  const tabs = [...(cols.includes('diario') ? [] : [['diario', 'Diário']]), ...cols.map((c) => [c, NAMES[c] || humanize(c)]), ['aprovar', 'Envios para aprovar']];

  return (
    <div className="page space-y-6">
      <PageHeader title="Diário" sub="O que foi feito em cada dia, registrado pelas conversas de trabalho e pela equipe." />
      <Segmented label="O que ver" value={col} onChange={(c) => setParams(c === 'diario' ? {} : { ver: c }, { replace: true })} options={tabs} />
      {err && <Notice>{err}</Notice>}
      {col === 'aprovar' ? <DiaryTab clinicId={selectedClinicId} cfg={conf.cfg} templates={conf.templates} />
        : !docs ? <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />
        : !cur ? <Empty title="Nenhum registro ainda.">Quando uma conversa registrar o dia, ele aparece aqui.</Empty> : (
          <div className="grid gap-6 md:grid-cols-[220px_1fr]">
            <ul className="flex min-w-0 gap-1 overflow-x-auto md:max-h-[70vh] md:flex-col md:overflow-y-auto">
              {list.map((d) => <li key={d.id} className="shrink-0"><button type="button" aria-current={d.id === cur.id} onClick={() => go({ dia: d.id })} className={cn('block w-full rounded-lg px-3 py-2 text-left text-sm', d.id === cur.id ? 'bg-accent font-medium' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground')}>{cap(longDate(d.doc_id))}{isHoldingView && <span className="block text-xs font-normal text-muted-foreground">{clinicName(d.clinic_id)}</span>}</button></li>)}
            </ul>
            <article className="surface min-w-0 p-5 md:p-7"><h2 className="mb-6 text-lg font-semibold">{cap(longDate(cur.doc_id))}</h2><DiaryDoc data={cur.data} /></article>
          </div>
        )}
    </div>
  );
}
