import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { KPI_TYPES, accountsMap, addDays, defaultAccountKey, kpiCounts, kpisOf, today } from '@/lib/prospect';

const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);

export default function MetricsTab({ clinicId, accountFilter, cfg }) {
  const KPIS = kpisOf(cfg);
  const accountCount = cfg.accounts.length;
  const [days, setDays] = useState(1);
  const [touches, setTouches] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let off = false;
    setTouches(null); setErr('');
    const from = addDays(today(), -(days - 1));
    base44.entities.ProspectTouch.filter({ clinic_id: clinicId, type: { $in: KPI_TYPES }, date: { $gte: from } }, '-date', 5000)
      .then((r) => { if (!off) setTouches(r); })
      .catch((e) => { if (!off) setErr(e.response?.data?.message || e.message); });
    return () => { off = true; };
  }, [clinicId, days]);

  if (err) return <p className="text-sm text-destructive">{err}</p>;
  if (!touches) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground/70" />;

  const real = kpiCounts(touches, accountFilter, KPIS, defaultAccountKey(cfg));
  const mult = (accountFilter ? 1 : accountCount) * days;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-sm text-foreground/80">
        <select className="native-select w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={1}>Hoje</option><option value={7}>Últimos 7 dias</option><option value={30}>Últimos 30 dias</option>
        </select>
        <span>{accountFilter ? accountsMap(cfg)[accountFilter] : `Todas as contas (meta × ${accountCount})`}</span>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-muted/60 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
            <tr><th className="px-3 py-2">Etapa</th><th className="px-3 py-2 text-right">Meta</th><th className="px-3 py-2 text-right">Feito</th><th className="px-3 py-2 text-right">% da meta</th><th className="px-3 py-2 text-right">Taxa real</th><th className="px-3 py-2 text-right">Taxa ideal</th></tr>
          </thead>
          <tbody>
            {KPIS.map((k, i) => {
              const meta = k.meta * mult;
              const prev = i > 0 ? real[KPIS[i - 1].key] : null;
              const rate = i > 0 && prev > 0 ? real[k.key] / prev : null;
              const below = rate != null && k.ideal != null && rate < k.ideal;
              return (
                <tr key={k.key} className="border-t border-border">
                  <td className="px-3 py-2 text-foreground">{k.nome}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{meta}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-semibold">{real[k.key]}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{pct(real[k.key] / meta)}</td>
                  <td className={`px-3 py-2 text-right tabular-nums ${below ? 'font-semibold text-destructive' : ''}`}>{pct(rate)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-muted-foreground/70">{k.ideal != null ? pct(k.ideal) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Taxa real = etapa ÷ etapa anterior; vermelho quando fica abaixo da taxa ideal. Só conta como ativação a primeira mensagem a um lead novo (tipo “Mensagem de ativação”).</p>
    </div>
  );
}
