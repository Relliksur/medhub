import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { base44 } from '@/api/base44Client';
import { addDays, defaultAccountKey, fmtDate, kpisOf, today } from '@/lib/prospect';
import { verifyTeam } from '@/lib/sdr';
import { errMsg } from '@/lib/prospect-actions';

const nm = (l) => (l ? l.full_name || l.name || l.handle || '(sem nome)' : '(lead removido)');

export default function VerifyTab({ clinicId, cfg, leads, onOpen }) {
  const accounts = cfg.accounts;
  const [account, setAccount] = useState(accounts[0]?.key || '');
  const [marco, setMarco] = useState(null);
  const [from, setFrom] = useState(addDays(today(), -7));
  const [touches, setTouches] = useState(null);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const to = today();

  // marco = data da última verificação desta conta (lê só o que veio depois; sem marco, a última semana)
  useEffect(() => {
    let off = false;
    base44.entities.DayLog.filter({ clinic_id: clinicId, kind: 'verificacao' }, '-day', 50).then((r) => {
      if (off) return;
      const last = r.find((x) => x.payload?.account === account);
      setMarco(last?.payload?.marco || null);
      setFrom(last?.payload?.marco || addDays(today(), -7));
    }).catch((e) => setErr(errMsg(e)));
    return () => { off = true; };
  }, [clinicId, account]);

  const load = useCallback(async () => {
    setTouches(null);
    try { setTouches(await base44.entities.ProspectTouch.filter({ clinic_id: clinicId, date: { $gte: from } }, '-date', 5000)); setErr(''); } catch (e) { setErr(errMsg(e)); }
  }, [clinicId, from]);
  useEffect(() => { load(); }, [load]);

  const byId = useMemo(() => new Map(leads.map((l) => [l.id, l])), [leads]);
  const r = useMemo(() => (touches ? verifyTeam({ touches, leads, from, to, account, defaultAccount: defaultAccountKey(cfg) }) : null), [touches, leads, from, to, account, cfg]);
  const meta = kpisOf(cfg).find((k) => k.key === 'ativ').meta;
  const days = Object.keys(r?.perDay || {}).sort();

  const save = async () => {
    setBusy(true); setErr(''); setSaved('');
    try {
      await base44.entities.DayLog.create({ clinic_id: clinicId, day: to, kind: 'verificacao', title: `Verificação ${account} ${to}`, payload: { account, from, to, marco: to, totals: r.totals, perDay: r.perDay, unanswered: r.unanswered.length, duplicates: r.duplicates.length, deviations: r.deviations.length } });
      setMarco(to); setSaved(`Verificação registrada. Próxima leitura a partir de ${fmtDate(to)}.`);
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-muted-foreground">Conta da equipe
          <select className="mt-0.5 block h-9 rounded-md border border-input bg-background px-2 text-sm" value={account} onChange={(e) => setAccount(e.target.value)}>{accounts.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}</select></label>
        <label className="text-xs text-muted-foreground">Ler a partir de<Input type="date" className="h-9 w-40" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <p className="pb-2 text-xs text-muted-foreground">{marco ? `Última verificação: ${fmtDate(marco)}.` : 'Sem verificação anterior: última semana.'} Aqui só se confere e se registra; nada é enviado.</p>
      </div>
      {err && <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{err}</p>}
      {saved && <p className="rounded-md bg-success/10 p-2 text-sm text-success">{saved}</p>}
      {!r ? <Loader2 className="h-6 w-6 animate-spin text-muted-foreground/70" /> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[['Ativações da equipe', r.totals.ativ, `meta ${meta}/dia`], ['Respostas', r.totals.resp], ['WhatsApp passados', r.totals.wpp, 'vão para o SDR'], ['Follow-ups da equipe', r.totals.follow]].map(([l, v, s]) => (
              <div key={l} className="rounded-xl border border-border bg-card p-3"><div className="text-2xl font-bold text-foreground">{v}</div><div className="text-xs text-foreground/80">{l}</div>{s && <div className="text-[11px] text-muted-foreground/70">{s}</div>}</div>))}
          </div>
          {days.length > 0 && (
            <section className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full min-w-[480px] text-sm"><thead className="bg-muted/60 text-left text-[11px] uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2">Dia</th><th className="px-3 py-2 text-right">Ativações</th><th className="px-3 py-2 text-right">Respostas</th><th className="px-3 py-2 text-right">WhatsApp</th><th className="px-3 py-2 text-right">Follow-ups</th></tr></thead>
                <tbody>{days.map((d) => <tr key={d} className="border-t border-border"><td className="px-3 py-1.5">{fmtDate(d)}</td><td className={`px-3 py-1.5 text-right font-mono ${r.perDay[d].ativ < meta ? 'text-destructive' : ''}`}>{r.perDay[d].ativ}</td><td className="px-3 py-1.5 text-right font-mono">{r.perDay[d].resp}</td><td className="px-3 py-1.5 text-right font-mono">{r.perDay[d].wpp}</td><td className="px-3 py-1.5 text-right font-mono">{r.perDay[d].follow}</td></tr>)}</tbody></table>
            </section>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            <section className="rounded-xl border border-warning/25 bg-warning/10 p-3">
              <h3 className="text-sm font-semibold text-warning">Respostas sem retorno da equipe ({r.unanswered.length})</h3>
              <p className="text-xs text-warning">Ele respondeu e ficou mais de 1 dia útil sem resposta.</p>
              <ul className="mt-1 space-y-0.5 text-sm">{r.unanswered.slice(0, 15).map((u) => <li key={u.lead_id}><button type="button" className="text-left hover:underline" onClick={() => byId.get(u.lead_id) && onOpen(byId.get(u.lead_id))}>{nm(byId.get(u.lead_id))}</button> <span className="text-xs text-muted-foreground">desde {fmtDate(u.since)}</span></li>)}{r.unanswered.length === 0 && <li className="text-xs text-muted-foreground">Nenhuma.</li>}</ul>
            </section>
            <section className="rounded-xl border border-border bg-card p-3">
              <h3 className="text-sm font-semibold text-foreground">Abordados por mais de uma conta ({r.duplicates.length})</h3>
              <ul className="mt-1 space-y-0.5 text-sm">{r.duplicates.slice(0, 15).map((id) => <li key={id}><button type="button" className="text-left hover:underline" onClick={() => byId.get(id) && onOpen(byId.get(id))}>⚠️ {nm(byId.get(id))}</button></li>)}{r.duplicates.length === 0 && <li className="text-xs text-muted-foreground">Nenhum.</li>}</ul>
            </section>
          </div>
          <section className="rounded-xl border border-border bg-card p-3">
            <h3 className="text-sm font-semibold text-foreground">Desvios do padrão de mensagem ({r.deviations.length})</h3>
            <ul className="mt-1 space-y-1 text-sm">{r.deviations.slice(0, 20).map((d, i) => <li key={i}><button type="button" className="font-medium hover:underline" onClick={() => byId.get(d.lead_id) && onOpen(byId.get(d.lead_id))}>{nm(byId.get(d.lead_id))}</button> <span className="text-xs text-muted-foreground/70">{fmtDate(d.date)}</span><ul className="ml-4 list-disc text-xs text-warning">{d.issues.map((m, n) => <li key={n}>{m}</li>)}</ul></li>)}{r.deviations.length === 0 && <li className="text-xs text-muted-foreground">Nenhum desvio nas mensagens do período.</li>}</ul>
          </section>
          <div><Button onClick={save} disabled={busy}>Registrar esta verificação</Button></div>
        </>
      )}
    </div>
  );
}
