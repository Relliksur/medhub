// Trabalhar uma etapa do fluxo (ou um grupo da faxina) uma pessoa por vez: /fila?m=atendimento&e=novo · /fila?grupo=reunioes
import React, { useMemo } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Loader2 } from 'lucide-react';
import { useFlow } from '@/lib/FlowContext';
import { PASSO, moduleItems, sortByNext } from '@/lib/flow';
import { adiado } from '@/lib/acoes';
import { today } from '@/lib/prospect';
import { faxina, pedido } from '@/lib/fila';
import Fila from '@/components/work/Fila';
import { Notice, PageHeader } from '@/components/shell/Page';
import { cn } from '@/lib/utils';

export default function FilaPage() {
  const [q] = useSearchParams();
  const { leads, mentees, error, lic, cfg, mods } = useFlow();
  const m = q.get('m'), e = q.get('e'), grupo = q.get('grupo');
  const M = mods[m]; const col = M?.byCol[e];
  const hoje = today();
  const itens = useMemo(() => (M ? moduleItems(m, { leads: leads || [], mentees: mentees || [], lic, cfg, mods }).filter((i) => i.kind === 'lead') : []), [M, m, leads, mentees, lic, cfg, mods]);
  const linhas = useMemo(() => {
    if (grupo) return faxina(leads || [], { cfg }).find((g) => g.id === grupo)?.linhas || [];
    return sortByNext(itens.filter((i) => i.col === e && !(adiado(i.raw)?.ate > hoje))).map((i) => pedido(i.raw, { cfg }) || { lead: i.raw, tipo: 'etapa', acao: i.next?.action || '', due: i.next?.due, atraso: i.next ? -i.next.days : 0 });
  }, [grupo, leads, cfg, itens, e, hoje]);
  if (!grupo && !col) return <Navigate to="/" replace />;
  const g = grupo && faxina([], {}).find((x) => x.id === grupo);
  const etapas = M?.columns.filter((c) => c.kind === 'open') || [];
  return (
    <div className="page max-w-4xl space-y-5">
      <Link to={grupo ? '/faxina' : M.path} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />{grupo ? 'Faxina' : `Quadro de ${M.name}`}</Link>
      <PageHeader title={grupo ? g?.nome : col.nome} sub={grupo ? g?.explica : PASSO[m]?.[col.custom ? col.anchor : e]} />
      {!grupo && (
        <nav aria-label="Etapas" className="flex items-center gap-1 overflow-x-auto pb-1 text-sm">
          {etapas.map((c, i) => <React.Fragment key={c.id}>{i > 0 && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60" />}<Link to={`/fila?m=${m}&e=${c.id}`} aria-current={c.id === e ? 'step' : undefined} className={cn('shrink-0 rounded-lg px-3 py-1.5', c.id === e ? 'bg-primary/15 font-medium text-foreground' : 'text-muted-foreground hover:text-foreground')}>{c.nome} <span className="tabular-nums text-muted-foreground">{leads ? itens.filter((x) => x.col === c.id).length : ''}</span></Link></React.Fragment>)}
        </nav>
      )}
      {error && <Notice>{error}</Notice>}
      {!leads && !error ? <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" /> : <Fila key={`${m}${e}${grupo}`} linhas={linhas} contagem={col?.nome} vazio={<p className="text-sm text-muted-foreground">Ninguém para chamar nesta etapa agora.</p>} />}
    </div>
  );
}
