import React, { useMemo } from 'react';
import { PHASE, defaultAccountKey, fmtDate, igUrl, nextStep, today } from '@/lib/prospect';

const label = (l) => l.full_name || l.name || (l.handle ? `@${l.handle}` : l.dm_title || l.id);

function Card({ title, hint, count, total, children }) {
  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-800">
        {title}
        <span className="font-mono text-xs font-normal text-slate-500">{total && total > count ? `${count} de ${total}` : count}</span>
      </h3>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
      <div className="flex flex-col gap-1.5">{children}</div>
    </section>
  );
}

function Row({ l, s, onOpen }) {
  const late = s.due < today();
  return (
    <button type="button" onClick={() => onOpen(l)} className="grid grid-cols-[1fr_auto] items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-left hover:bg-slate-100">
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-slate-800">{label(l)}</span>
        <span className="block truncate text-xs text-slate-500">{[l.specialty, l.city].filter(Boolean).join(' · ') || PHASE[l.phase]?.nome}</span>
        <span className="block truncate text-xs text-slate-600">{s.action}</span>
      </span>
      <span className="flex flex-col items-end gap-0.5">
        <span className={`font-mono text-xs ${late ? 'font-semibold text-rose-600' : 'text-amber-600'}`}>{fmtDate(s.due)}</span>
        <span className="text-[10px] text-slate-400">{PHASE[l.phase]?.nome}</span>
        {l.handle && <a className="text-[10px] text-blue-600 hover:underline" href={igUrl(l.handle)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>abrir perfil</a>}
      </span>
    </button>
  );
}

const LIMIT = 25;

export default function TodayTab({ leads, onOpen, accountFilter, cfg }) {
  const hoje = today();
  const b = useMemo(() => {
    const out = { resp: [], fu: [], fila: [], wpp: [], inf: [] };
    for (const l of leads) {
      if (accountFilter && !(Array.isArray(l.accounts) && l.accounts.length ? l.accounts : [defaultAccountKey(cfg)]).includes(accountFilter)) continue;
      const s = nextStep(l, hoje, cfg);
      if (!s) continue;
      if (s.kind === 'fu' && s.due > hoje) continue;
      if (s.kind === 'inf' && s.due > hoje) continue;
      out[s.kind].push({ l, s });
    }
    for (const k of Object.keys(out)) out[k].sort((x, y) => x.s.due.localeCompare(y.s.due));
    return out;
  }, [leads, accountFilter, hoje]);

  const block = (k) => b[k].slice(0, LIMIT).map(({ l, s }) => <Row key={l.id} l={l} s={s} onOpen={onOpen} />);
  const empty = (k, msg) => b[k].length === 0 && <p className="text-xs text-slate-400">{msg}</p>;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[['Responder agora', b.resp.length], ['Follows vencidos', b.fu.length], ['Fila de ativação', b.fila.length], ['Passou o WhatsApp', b.wpp.length], ['Follow infinito', b.inf.length]].map(([n, v]) => (
          <div key={n} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="font-mono text-2xl text-slate-900">{v}</div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">{n}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Responder agora" hint="O médico respondeu e a próxima mensagem é nossa. Não conta na meta." count={Math.min(b.resp.length, LIMIT)} total={b.resp.length}>{block('resp')}{empty('resp', 'Nenhuma resposta pendente.')}</Card>
        <Card title="Próximo passo da sequência (vencidos)" hint="Ativação → +1 dia → +2 dias → mapeamento → +1 → +2 → direcionamento → +1 → follow infinito. Sem resposta, segue para a próxima etapa." count={Math.min(b.fu.length, LIMIT)} total={b.fu.length}>{block('fu')}{empty('fu', 'Nada vencido.')}</Card>
        <Card title="Fila de ativação" hint="Médicos validados, ainda sem a primeira mensagem. Cada envio conta 1 na meta." count={Math.min(b.fila.length, LIMIT)} total={b.fila.length}>{block('fila')}{empty('fila', 'Fila vazia.')}</Card>
        <Card title="Passou o WhatsApp → SDR" hint="Saída do fluxo: o número vai para o SDR ligar e agendar." count={Math.min(b.wpp.length, LIMIT)} total={b.wpp.length}>{block('wpp')}{empty('wpp', 'Ninguém aguardando o SDR.')}</Card>
        <Card title="Follow-up infinito · prontos para reativar" hint="Quem não respondeu a sequência. Convidar para eventos ou mandar conteúdo relevante (sugestão: a cada 30 dias). Nunca a mesma copy." count={Math.min(b.inf.length, LIMIT)} total={b.inf.length}>{block('inf')}{empty('inf', 'Nenhum pronto para reativar.')}</Card>
      </div>
    </div>
  );
}
