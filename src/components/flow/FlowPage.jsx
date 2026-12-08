import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BarChart3, KanbanSquare, List, Loader2, Lock, MoreHorizontal, Plus, Search, SlidersHorizontal, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ToastAction } from '@/components/ui/toast';
import { useToast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';
import { useFlow, errMsg } from '@/lib/FlowContext';
import { EMPTY_FILTERS, applyFilters, countBy, hiddenFilterCount, isLate, isOpen, moduleItems } from '@/lib/flow';
import { accountsMap, defaultAccountKey } from '@/lib/prospect';
import { FLOW_ICONS, MODULE_TOOLS } from '@/components/flow/icons';
import FlowBoard from '@/components/flow/FlowBoard';
import StageDialogs from '@/components/flow/StageDialogs';
import { FlowList, FlowMetrics, FlowToday } from '@/components/flow/FlowViews';
import MenteeSheet from '@/components/flow/MenteeSheet';
import { personTabs } from '@/components/flow/PersonTabs';
import LeadSheet from '@/components/prospect/LeadSheet';

const sel = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';
const VIEWS = [['kanban', 'Quadro', KanbanSquare], ['lista', 'Lista', List], ['hoje', 'Hoje', Sun], ['metricas', 'Métricas', BarChart3]];

function Locked({ M }) {
  const Icon = FLOW_ICONS[M.icon];
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-6 py-20 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="h-6 w-6" /></span>
      <h1 className="font-heading text-xl font-bold">{M.name} não está no plano desta empresa</h1>
      <p className="text-sm text-muted-foreground">{M.desc}</p>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Lock className="h-3.5 w-3.5" />Quem administra liga o módulo em Configurações › Módulos e etapas.</p>
    </div>
  );
}

/** Novo lead/cliente. Sem `col`, entra na primeira etapa; o botão “Adicionar” de cada coluna já abre com a etapa escolhida. */
function NewItemDialog({ module, M, col, open, onClose }) {
  const { cfg, leads, create } = useFlow();
  const openCols = M.columns.filter((c) => c.kind === 'open');
  const [f, setF] = useState({ name: '', handle: '', phone: '', specialty: '', city: '', src: '', account: defaultAccountKey(cfg), col: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const colId = f.col || col?.id || openCols[0]?.id;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const social = module === 'social';
  const submit = async () => {
    setErr('');
    const handle = f.handle.trim().replace(/^@/, '').toLowerCase();
    if (!f.name.trim() && !handle) { setErr(social ? 'Informe o @ ou o nome.' : 'Informe o nome.'); return; }
    if (handle && leads?.some((l) => l.handle === handle)) { setErr('Este @ já está no sistema.'); return; }
    setBusy(true);
    try {
      await create(module, colId, {
        handle, name: f.name.trim(), specialty: f.specialty.trim(), city: f.city.trim(),
        ...(social ? { accounts: [f.account] } : { sdr_phone: f.phone.trim(), sdr_origin: f.src.trim() || 'manual' }),
      });
      setF({ name: '', handle: '', phone: '', specialty: '', city: '', src: '', account: f.account, col: '' });
      onClose();
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{M.art || 'Novo'} {M.newLabel} em {M.name}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-muted-foreground">Nome<Input value={f.name} onChange={set('name')} /></label>
          <label className="text-xs text-muted-foreground">@ do Instagram<Input value={f.handle} onChange={set('handle')} placeholder="dr.exemplo" /></label>
          {!social && <label className="text-xs text-muted-foreground">Telefone / WhatsApp<Input value={f.phone} onChange={set('phone')} /></label>}
          <label className="text-xs text-muted-foreground">Especialidade<Input value={f.specialty} onChange={set('specialty')} /></label>
          <label className="text-xs text-muted-foreground">Cidade<Input value={f.city} onChange={set('city')} /></label>
          {social
            ? <label className="text-xs text-muted-foreground">Conta que vai abordar<select className={sel} value={f.account} onChange={set('account')}>{Object.entries(accountsMap(cfg)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            : <label className="text-xs text-muted-foreground">Origem<Input value={f.src} onChange={set('src')} placeholder="indicação, anúncio…" /></label>}
          <label className="col-span-2 text-xs text-muted-foreground">Etapa<select className={sel} value={colId} onChange={set('col')}>{openCols.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        </div>
        {social && <p className="text-xs text-muted-foreground">Antes de abordar, valide o perfil. A ficha bloqueia mensagens para mentorados.</p>}
        {err && <p className="text-sm text-destructive">{err}</p>}
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={submit} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Criar'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function FlowPage({ module }) {
  const { clinicId, lic, mods, cfg, conf, leads, mentees, loading, error, reload, plan, move, canManage, menteeHandles } = useFlow();
  const M = mods[module];
  const Icon = FLOW_ICONS[M.icon];
  const navigate = useNavigate();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const view = VIEWS.some((v) => v[0] === params.get('v')) ? params.get('v') : 'kanban';
  const [f, setF] = useState(EMPTY_FILTERS);
  const [open, setOpen] = useState(null);
  const [confirm, setConfirm] = useState(null); // { item, col, to }
  const [creating, setCreating] = useState(null); // { col }
  const [stage, setStage] = useState(null); // { mode, col }
  const [busy, setBusy] = useState(false);

  const all = useMemo(() => (leads && mentees ? moduleItems(module, { leads, mentees, lic, cfg, mods }) : []), [module, leads, mentees, lic, cfg, mods]);
  const items = useMemo(() => applyFilters(all, f), [all, f]);
  const scoped = useMemo(() => applyFilters(all, { ...f, late: false, none: false }), [all, f]); // base dos números dos atalhos
  const srcs = useMemo(() => countBy(all, (i) => i.src).map((x) => x[0]).sort(), [all]);
  const specs = useMemo(() => [...new Set(all.map((i) => i.raw.specialty).filter(Boolean))].sort(), [all]);
  const owners = useMemo(() => [...new Set(all.map((i) => i.owner).filter(Boolean))].sort(), [all]);
  const scores = useMemo(() => [...new Set(all.map((i) => i.score).filter(Boolean))].sort(), [all]);
  const sideCount = all.filter((i) => M.byCol[i.col]?.kind === 'side').length;
  const tabs = useMemo(() => personTabs({ lic, mods }), [lic, mods]);

  if (!clinicId) return <div className="p-8 text-center text-muted-foreground">Selecione uma empresa (menu superior) para abrir {M.name}.</div>;
  if (!lic[module]) return <Locked M={M} />;

  const allN = view === 'kanban' && !f.side ? scoped.filter((i) => i.ck !== 'side').length : scoped.length; // o quadro esconde o que está fora do funil
  const lateN = scoped.filter(isLate).length;
  const noneN = scoped.filter((i) => isOpen(i) && !i.next).length;
  const quick = f.late ? 'late' : f.none ? 'none' : 'all';
  const setQuick = (k) => setF({ ...f, late: k === 'late', none: k === 'none' });
  const hidden = hiddenFilterCount(f) + (view === 'kanban' && f.side ? 1 : 0);
  const tools = MODULE_TOOLS[module] || [];

  const run = async (item, col, to) => {
    setBusy(true);
    try {
      await move(item, col);
      if (to) {
        const T = mods[to];
        toast({ title: `${item.title} passou para ${T.name}`, description: `Agora está em ${T.columns[0].nome}.`, action: <ToastAction altText={`Abrir ${T.name}`} onClick={() => navigate(T.path)}>Abrir {T.name}</ToastAction> });
      }
    } catch (e) { toast({ variant: 'destructive', title: 'Não foi possível mover', description: errMsg(e) }); } finally { setBusy(false); setConfirm(null); }
  };
  const onMove = (item, col) => {
    const r = plan(item, col);
    if (!r) return;
    if (r.handoff) setConfirm({ item, col, to: r.handoff });
    else run(item, col, null);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-start justify-between gap-3 px-4 pb-3 pt-5 md:px-6">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 font-heading text-2xl font-bold"><Icon className="h-6 w-6 text-primary" />{M.name}</h1>
          <p className="text-sm text-muted-foreground max-md:hidden">{M.tag}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Visão">
            {VIEWS.map(([id, label, VIcon]) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => setParams(id === 'kanban' ? {} : { v: id }, { replace: true })}
                className={cn('flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors', view === id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}>
                <VIcon className="h-3.5 w-3.5" /><span className="max-sm:hidden">{label}</span>
              </button>
            ))}
          </div>
          {tools.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="icon" variant="outline" aria-label="Mais ferramentas"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">{tools.map((t) => <DropdownMenuItem key={t.to} asChild><Link to={t.to}>{t.label}</Link></DropdownMenuItem>)}</DropdownMenuContent>
            </DropdownMenu>
          )}
          <Button size="sm" onClick={() => setCreating({ col: null })}><Plus className="mr-1 h-4 w-4" />{M.art || 'Novo'} {M.newLabel}</Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 px-4 pb-3 md:px-6">
        <div className="relative min-w-[10rem] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="h-9 pl-8" type="search" placeholder="Buscar" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} aria-label="Buscar" />
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="h-9"><SlidersHorizontal className="mr-1.5 h-4 w-4" />Filtros{hidden > 0 && <span className="ml-1.5 rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">{hidden}</span>}</Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 space-y-3">
            <label className="block text-xs text-muted-foreground">{M.srcLabel}<select className={sel} value={f.src} onChange={(e) => setF({ ...f, src: e.target.value })}><option value="">Todas</option>{srcs.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="block text-xs text-muted-foreground">Especialidade<select className={sel} value={f.spec} onChange={(e) => setF({ ...f, spec: e.target.value })}><option value="">Todas</option>{specs.map((s) => <option key={s}>{s}</option>)}</select></label>
            {owners.length > 0 && <label className="block text-xs text-muted-foreground">Responsável<select className={sel} value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })}><option value="">Todos</option>{owners.map((s) => <option key={s}>{s}</option>)}</select></label>}
            {scores.length > 0 && <label className="block text-xs text-muted-foreground">Nota (score)<select className={sel} value={f.score} onChange={(e) => setF({ ...f, score: e.target.value })}><option value="">Todas</option>{scores.map((s) => <option key={s}>{s}</option>)}</select></label>}
            {view === 'kanban' && sideCount > 0 && (
              <label className="flex items-center justify-between gap-2 text-sm"><span>Mostrar fora do funil <span className="text-xs text-muted-foreground">({sideCount})</span></span><Switch checked={f.side} onCheckedChange={(v) => setF({ ...f, side: v })} /></label>
            )}
            {hidden > 0 && <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setF({ ...f, src: '', spec: '', owner: '', score: '', side: false })}>Limpar filtros</button>}
          </PopoverContent>
        </Popover>
        <div className="flex gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Atalhos">
          {[['all', 'Todas', allN], ['late', 'Atrasadas', lateN], ['none', 'Sem ação', noneN]].map(([k, label, n]) => (
            <button key={k} type="button" aria-pressed={quick === k} onClick={() => setQuick(k)}
              className={cn('flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-medium transition-colors', quick === k ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}>
              {label}<span className={cn('text-xs tabular-nums', k === 'late' && n > 0 ? 'text-destructive' : 'text-muted-foreground')}>{n}</span>
            </button>
          ))}
        </div>
      </div>

      {error && <p className="mx-4 mb-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive md:mx-6">{error}</p>}
      {loading ? <div className="grid flex-1 place-items-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        : view === 'kanban' ? <FlowBoard module={module} M={M} items={items} lic={lic} showSide={f.side} canManage={canManage} onOpen={setOpen} onMove={onMove} onAdd={(col) => setCreating({ col })} onStage={(mode, col) => setStage({ mode, col })} />
        : view === 'lista' ? <FlowList module={module} M={M} items={items} onOpen={setOpen} />
        : view === 'hoje' ? <FlowToday module={module} M={M} items={items} onOpen={setOpen} />
        : <FlowMetrics module={module} M={M} items={items} />}

      {open && (open.kind === 'mentee'
        ? <MenteeSheet mentee={open.raw} onClose={() => setOpen(null)} onChanged={reload} />
        : <LeadSheet lead={open.raw} menteeHandles={menteeHandles} onClose={() => setOpen(null)} onChanged={reload} cfg={cfg} templates={conf.templates} tabs={tabs} statusLabel={`${M.name} · ${M.byCol[open.col]?.nome}`} initialTab={module === 'pos' ? 'pos' : module === 'vendas' ? 'vendas' : module === 'atendimento' ? 'atendimento' : 'social'} />)}

      <Dialog open={!!confirm} onOpenChange={(o) => !o && !busy && setConfirm(null)}>
        <DialogContent>
          {confirm && (<>
            <DialogHeader><DialogTitle>Passar {confirm.item.title} para {mods[confirm.to].name}?</DialogTitle></DialogHeader>
            <p className="text-sm text-muted-foreground">É a mesma ficha, com todo o histórico: ela deixa {M.name} e passa a aparecer em <b>{mods[confirm.to].name} › {mods[confirm.to].columns[0].nome}</b>, onde ganha uma aba própria para as informações dessa fase.</p>
            <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setConfirm(null)}>Cancelar</Button><Button disabled={busy} onClick={() => run(confirm.item, confirm.col, confirm.to)}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : `Passar para ${mods[confirm.to].name}`}</Button></DialogFooter>
          </>)}
        </DialogContent>
      </Dialog>
      <NewItemDialog key={creating?.col?.id || 'new'} module={module} M={M} col={creating?.col} open={!!creating} onClose={() => setCreating(null)} />
      <StageDialogs module={module} M={M} state={stage} items={all} onClose={() => setStage(null)} />
    </div>
  );
}
