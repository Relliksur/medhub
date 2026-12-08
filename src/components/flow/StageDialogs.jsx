import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { errMsg, useFlow } from '@/lib/FlowContext';
import { newStageId } from '@/lib/flow';

const sel = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';

/**
 * Renomear, criar e excluir etapas do quadro (só administrador).
 * `state` = { mode: 'rename' | 'add' | 'delete', col }  — col é a coluna clicada (em 'add' é a etapa depois da qual criar; null = no fim).
 * Etapas do motor (as de fábrica) só podem ser renomeadas; as criadas aqui também podem ser excluídas.
 */
export default function StageDialogs({ module, M, state, items, onClose }) {
  const { saveFlow, move } = useFlow();
  const [name, setName] = useState('');
  const [after, setAfter] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const col = state?.col;

  useEffect(() => {
    if (!state) return;
    setErr('');
    setName(state.mode === 'rename' ? col.nome : '');
    setAfter(col && col.kind !== 'side' ? col.id : (M.columns.filter((c) => c.kind === 'open').slice(-1)[0]?.id || ''));
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!state) return null;

  const run = async (fn) => {
    setBusy(true); setErr('');
    try { await fn(); onClose(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  const clean = name.trim();

  const rename = () => run(() => saveFlow((flow) => {
    if (col.custom) {
      flow.custom_stages = flow.custom_stages || {};
      flow.custom_stages[module] = (flow.custom_stages[module] || []).map((x) => (x.id === col.id ? { ...x, nome: clean || x.nome } : x));
    } else {
      flow.stage_names = flow.stage_names || {};
      flow.stage_names[module] = { ...(flow.stage_names[module] || {}) };
      if (clean && clean !== col.base) flow.stage_names[module][col.id] = clean; else delete flow.stage_names[module][col.id];
    }
    return flow;
  }));

  const add = () => run(async () => {
    if (!clean) throw new Error('Dê um nome à etapa.');
    await saveFlow((flow) => {
      flow.custom_stages = flow.custom_stages || {};
      flow.custom_stages[module] = [...(flow.custom_stages[module] || []), { id: newStageId(), nome: clean, anchor: after }];
      return flow;
    });
  });

  // Excluir: as fichas da etapa voltam para a etapa de antes; depois a etapa some da configuração.
  const remove = () => run(async () => {
    const inside = items.filter((i) => i.col === col.id);
    for (const it of inside) await move(it, col.after || col.anchor);
    await saveFlow((flow) => {
      const list = flow.custom_stages?.[module] || [];
      const gone = list.find((x) => x.id === col.id);
      flow.custom_stages[module] = list.filter((x) => x.id !== col.id).map((x) => (x.anchor === col.id ? { ...x, anchor: gone?.anchor } : x));
      return flow;
    });
  });

  const back = col && M.byCol[col.after || col.anchor]?.nome;
  const inside = col ? items.filter((i) => i.col === col.id).length : 0;
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        {state.mode === 'rename' && (<>
          <DialogHeader><DialogTitle>Renomear etapa</DialogTitle></DialogHeader>
          <label className="text-xs text-muted-foreground">Nome da etapa<Input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && rename()} /></label>
          {!col.custom && <p className="text-xs text-muted-foreground">Esta é uma etapa de fábrica: dá para renomear, mas ela continua ligada às regras do módulo. Deixe vazio para voltar ao nome “{col.base}”.</p>}
          {err && <p className="text-sm text-destructive">{err}</p>}
          <DialogFooter><Button variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button><Button disabled={busy} onClick={rename}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar'}</Button></DialogFooter>
        </>)}
        {state.mode === 'add' && (<>
          <DialogHeader><DialogTitle>Nova etapa em {M.name}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <label className="text-xs text-muted-foreground">Nome da etapa<Input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="Ex.: Aguardando documento" /></label>
            <label className="text-xs text-muted-foreground">Depois de
              <select className={sel} value={after} onChange={(e) => setAfter(e.target.value)}>{M.columns.filter((c) => c.kind !== 'side').map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
          </div>
          <p className="text-xs text-muted-foreground">A etapa nova aparece só neste quadro. As fichas dela seguem as regras da etapa anterior e aparecem na etapa de fábrica mais próxima nas outras telas.</p>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <DialogFooter><Button variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button><Button disabled={busy} onClick={add}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Criar etapa'}</Button></DialogFooter>
        </>)}
        {state.mode === 'delete' && (<>
          <DialogHeader><DialogTitle>Excluir a etapa “{col.nome}”?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">{inside ? `${inside} ficha${inside > 1 ? 's' : ''} ${inside > 1 ? 'voltam' : 'volta'} para “${back}”. ` : ''}Nenhuma ficha é apagada.</p>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <DialogFooter><Button variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button><Button variant="destructive" disabled={busy} onClick={remove}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Excluir etapa'}</Button></DialogFooter>
        </>)}
      </DialogContent>
    </Dialog>
  );
}
