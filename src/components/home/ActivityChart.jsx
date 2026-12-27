import React, { useState } from 'react';
import { fmtDate } from '@/lib/prospect';

const SERIES = [['sent', 'Mensagens enviadas', 'var(--chart-1)'], ['got', 'Respostas', 'var(--chart-2)']];
const nice = (n) => { const p = 10 ** Math.floor(Math.log10(Math.max(1, n))); return [1, 2, 5, 10].map((k) => k * p).find((k) => k >= n) || n; };
const H = 132;

/** Colunas por dia: mensagens nossas e respostas. days = [{ date, sent, got }] */
export default function ActivityChart({ days }) {
  const [on, setOn] = useState(null);
  const top = nice(Math.max(1, ...days.map((d) => Math.max(d.sent, d.got))));
  const cur = on == null ? null : days[on];
  return (
    <figure>
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex gap-4">{SERIES.map(([k, n, c]) => <span key={k} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: c }} />{n}</span>)}</span>
        <span className="tabular-nums" aria-live="polite">{cur ? `${fmtDate(cur.date)}: ${cur.sent} enviadas, ${cur.got} respostas` : ''}</span>
      </figcaption>
      <div className="relative mt-4 pl-9" onMouseLeave={() => setOn(null)}>
        {[1, 0.5, 0].map((f) => <div key={f} className="absolute left-0 right-0 flex items-center" style={{ top: (1 - f) * H, height: 0 }}><span className="w-7 pr-1 text-right text-[11px] tabular-nums text-muted-foreground">{top * f % 1 ? '' : (top * f).toLocaleString('pt-BR')}</span><span className="ml-2 h-px flex-1 bg-border" /></div>)}
        <div className="relative flex" style={{ height: H }}>
          {days.map((d, i) => (
            <button key={d.date} type="button" onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)} onClick={() => setOn(i)} aria-label={`${fmtDate(d.date)}: ${d.sent} enviadas, ${d.got} respostas`}
              className={`flex h-full min-w-0 flex-1 items-end justify-center gap-[2px] rounded-t transition-colors ${on === i ? 'bg-accent' : ''}`}>
              {SERIES.map(([k, , c]) => <span key={k} className="w-[36%] max-w-[12px] rounded-t-[4px]" style={{ height: d[k] ? Math.max(3, (d[k] / top) * H) : 0, background: c }} />)}
            </button>
          ))}
        </div>
        <div className="mt-1.5 flex text-[11px] tabular-nums text-muted-foreground">{days.map((d, i) => <span key={d.date} className="min-w-0 flex-1 text-center">{(days.length - 1 - i) % 3 === 0 ? d.date.slice(8, 10) : ''}</span>)}</div>
      </div>
      <table className="sr-only"><caption>Atividade por dia</caption><thead><tr><th>Dia</th><th>Enviadas</th><th>Respostas</th></tr></thead><tbody>{days.map((d) => <tr key={d.date}><td>{fmtDate(d.date)}</td><td>{d.sent}</td><td>{d.got}</td></tr>)}</tbody></table>
    </figure>
  );
}
