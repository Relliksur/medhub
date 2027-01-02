// Faxina: o que ficou parado, por grupo, resolvido em lote. Tudo o que é gravado aqui dá para desfazer por 7 dias.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Loader2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';
import { useFlow } from '@/lib/FlowContext';
import { usePermissions } from '@/lib/permissions';
import { nomeDe } from '@/lib/acoes';
import { cargaDe, faxina, lote } from '@/lib/fila';
import { fmtDate } from '@/lib/prospect';
import { aplicarLote, desfazerLote, errMsg, lotesFeitos } from '@/lib/prospect-actions';
import { Empty, Notice, PageHeader } from '@/components/shell/Page';
import { useListas } from '@/components/work/listas';
import { cn } from '@/lib/utils';

const pes = (n) => `${n.toLocaleString('pt-BR')} ${n === 1 ? 'pessoa' : 'pessoas'}`;

export default function Faxina() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { leads, error, cfg, scopeIds, clinicId, reload, openLead, isHoldingView, clinicName } = useFlow();
  const { closers } = useListas();
  const edita = usePermissions().can('Prospecção', 'edit');
  const grupos = useMemo(() => (leads ? faxina(leads, { cfg }) : null), [leads, cfg]);
  const [aba, setAba] = useState('');
  const [fora, setFora] = useState(() => new Set()); // desmarcados
  const [porDia, setPorDia] = useState(10);
  const [closer, setCloser] = useState('');
  const [mostra, setMostra] = useState(60);
  const [pede, setPede] = useState(null); // { acao, titulo, texto }
  const [anda, setAnda] = useState(null);
  const [err, setErr] = useState('');
  const [feitos, setFeitos] = useState([]);
  const escopo = scopeIds.join(',');
  const lerFeitos = useCallback(() => lotesFeitos(escopo.split(',')).then(setFeitos).catch(() => {}), [escopo]);
  useEffect(() => { lerFeitos(); }, [lerFeitos]);

  const g = grupos?.find((x) => x.id === aba) || grupos?.find((x) => x.linhas.length) || grupos?.[0];
  useEffect(() => { setFora(new Set()); setMostra(60); }, [g?.id]);
  const total = grupos?.reduce((s, x) => s + x.linhas.length, 0) || 0;
  const marcadas = g ? g.linhas.filter((r) => !fora.has(r.lead.id)) : [];
  const opcoes = { grupo: g?.id, porDia: Number(porDia) || 10, carga: leads ? cargaDe(leads) : {}, closer };
  const previa = pede?.acao === 'espalhar' ? lote(marcadas, 'espalhar', opcoes) : null;

  const roda = async () => {
    const { acao, titulo } = pede; const x = lote(marcadas, acao, opcoes);
    setPede(null); setErr(''); setAnda(0);
    try {
      await aplicarLote({ clinicId, ...x, titulo: `${g.nome}: ${titulo.toLowerCase()}`, user, onProgress: setAnda });
      toast({ title: `${pes(x.grava.length)}: feito`, description: 'Se mudar de ideia, use Desfazer no fim da tela.' });
      setFora(new Set());
    } catch (e) { setErr(`Parou no meio: ${errMsg(e)} O que já foi gravado pode ser desfeito no fim da tela.`); }
    await Promise.all([reload(), lerFeitos()]); setAnda(null);
  };
  const volta = async (l) => { setErr(''); setAnda(0); try { const n = await desfazerLote(l); toast({ title: 'Desfeito', description: n ? `${pes(n)} já ${n === 1 ? 'tinha' : 'tinham'} mudado depois e ${n === 1 ? 'ficou como está' : 'ficaram como estão'}.` : undefined }); } catch (e) { setErr(errMsg(e)); } await Promise.all([reload(), lerFeitos()]); setAnda(null); };
  const troca = (id) => setFora((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const acoes = [
    { acao: 'espalhar', rotulo: `Voltar a falar, ${opcoes.porDia} por dia`, titulo: 'Dar um dia para cada uma' },
    { acao: 'follow', rotulo: 'Follow infinito', titulo: 'Mandar para o follow infinito', texto: 'Saem da sequência e seguem recebendo conteúdo de tempos em tempos. As fichas e o histórico continuam.' },
    { acao: 'perdeu', rotulo: 'Perdido', titulo: 'Marcar como perdido', texto: 'Saem de todas as filas. As fichas e o histórico continuam.' },
  ];

  return (
    <div className="page space-y-6">
      <PageHeader title="Faxina" sub={leads ? (total ? `${pes(total)} com a próxima ação parada. Resolva por grupo: a fila do dia fica só com o que é de agora.` : 'Nada parado. A fila do dia está em ordem.') : 'Procurando o que ficou parado…'} />
      {(error || err) && <Notice>{error || err}</Notice>}
      {!grupos && !error && <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />}
      {grupos && (
        <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <ul className="space-y-1" aria-label="Grupos">
            {grupos.map((x) => (
              <li key={x.id}><button type="button" aria-current={x.id === g.id} disabled={anda !== null} onClick={() => { setAba(x.id); if (window.innerWidth < 1024) setTimeout(() => document.getElementById('grupo')?.scrollIntoView({ behavior: 'smooth' }), 60); }} className={cn('flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors', x.id === g.id ? 'bg-accent font-medium' : 'hover:bg-accent/60', !x.linhas.length && 'text-muted-foreground')}><span>{x.nome}</span><span className="tabular-nums text-muted-foreground">{x.linhas.length || 'ok'}</span></button></li>
            ))}
          </ul>
          <section id="grupo" className="surface min-w-0 scroll-mt-4" aria-label={g.nome}>
            <div className="space-y-4 border-b border-border p-5">
              <p className="text-[15px]">{g.explica}</p>
              {g.umaUma ? g.linhas.length > 0 && <Button asChild><Link to={`/fila?grupo=${g.id}`}>Resolver uma a uma<ArrowRight className="ml-1.5 h-4 w-4" /></Link></Button> : edita && g.linhas.length > 0 && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    {[...acoes].sort((a, b) => (b.acao === g.sugere) - (a.acao === g.sugere)).map((a, i) => <Button key={a.acao} variant={i === 0 ? 'default' : 'outline'} disabled={!marcadas.length || anda !== null} onClick={() => setPede(a)}>{a.rotulo}</Button>)}
                    <label className="ml-1 flex items-center gap-2 text-[13px] text-muted-foreground">Por dia<Input type="number" min="1" max="60" className="h-9 w-16" value={porDia} onChange={(e) => setPorDia(e.target.value)} /></label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2"><Input list="fx-closers" aria-label="Responsável" placeholder="Definir responsável" className="h-9 w-48" value={closer} onChange={(e) => setCloser(e.target.value)} /><datalist id="fx-closers">{closers.map((c) => <option key={c} value={c} />)}</datalist><Button size="sm" variant="outline" disabled={!closer.trim() || !marcadas.length || anda !== null} onClick={() => setPede({ acao: 'closer', titulo: 'Definir responsável', texto: `${closer} passa a ser responsável. A data não muda, então elas continuam neste grupo.` })}>Aplicar</Button></div>
                </>
              )}
              {anda !== null && <p className="flex items-center gap-2 text-sm" role="status"><Loader2 className="h-4 w-4 animate-spin" />Gravando{anda ? `: ${anda.toLocaleString('pt-BR')} prontas` : '…'} Não feche esta tela.</p>}
            </div>
            {g.linhas.length === 0 ? <Empty title="Grupo em ordem." /> : (
              <>
                {!g.umaUma && edita && <label className="flex cursor-pointer items-center gap-3 border-b border-border px-5 py-3 text-sm"><Checkbox checked={marcadas.length === g.linhas.length ? true : marcadas.length ? 'indeterminate' : false} onCheckedChange={() => setFora(marcadas.length === g.linhas.length ? new Set(g.linhas.map((r) => r.lead.id)) : new Set())} />{pes(marcadas.length)} {marcadas.length === 1 ? 'marcada' : 'marcadas'} de {g.linhas.length.toLocaleString('pt-BR')}</label>}
                <ul className="divide-y divide-border">
                  {g.linhas.slice(0, mostra).map((r) => (
                    <li key={r.lead.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                      {!g.umaUma && edita && <Checkbox aria-label={`Marcar ${nomeDe(r.lead)}`} checked={!fora.has(r.lead.id)} onCheckedChange={() => troca(r.lead.id)} />}
                      <button type="button" onClick={() => openLead(r.lead)} className="min-w-0 flex-1 text-left"><span className="block truncate font-medium hover:underline">{nomeDe(r.lead)}</span><span className="block truncate text-[13px] text-muted-foreground">{[r.lead.specialty, r.lead.city, r.lead.sdr_score && `nota ${String(r.lead.sdr_score).split(" (")[0]}`, r.lead.sdr_closer, isHoldingView && clinicName(r.lead.clinic_id)].filter(Boolean).join(' · ') || r.acao}</span></button>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">há {r.atraso} {r.atraso === 1 ? 'dia' : 'dias'}</span>
                    </li>
                  ))}
                </ul>
                {g.linhas.length > mostra && <Button variant="ghost" className="w-full" onClick={() => setMostra(mostra + 200)}>Mostrar mais ({(g.linhas.length - mostra).toLocaleString('pt-BR')})</Button>}
              </>
            )}
          </section>
        </div>
      )}
      {edita && feitos.length > 0 && (
        <section><h2 className="mb-2 text-[15px] font-semibold">Feito nos últimos 7 dias</h2>
          <ul className="surface divide-y divide-border">{feitos.map((l) => <li key={l.quando} className="flex items-center justify-between gap-3 px-5 py-3 text-sm"><span className="min-w-0"><span className="block truncate">{l.titulo}{!l.inteiro && ' (parou no meio)'}</span><span className="text-[13px] text-muted-foreground">{pes(l.partes.reduce((s, p) => s + p.data.volta.length, 0))}, {fmtDate(l.quando.slice(0, 10))}</span></span><Button size="sm" variant="outline" disabled={anda !== null} onClick={() => volta(l)}><Undo2 className="mr-1.5 h-4 w-4" />Desfazer</Button></li>)}</ul></section>
      )}
      <AlertDialog open={!!pede} onOpenChange={(o) => !o && setPede(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>{pede?.titulo}: {pes(marcadas.length)}</AlertDialogTitle><AlertDialogDescription>{previa ? `Até ${opcoes.porDia} por dia útil, contando quem já está marcado. A última fica para ${fmtDate(previa.ate)}. Quem falar com você antes volta para a frente da fila.` : pede?.texto}</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={roda}>Confirmar</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
