import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Pencil, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import { base44 } from '@/api/base44Client';
import { useClinic } from '@/lib/ClinicContext';
import { useProspectConfig } from '@/lib/useProspectConfig';
import { DEFAULT_TEMPLATES, TEMPLATE_GROUPS } from '@/lib/prospect-defaults';
import { PHASES } from '@/lib/prospect';
import { SDR_STAGES } from '@/lib/sdr';
import { errMsg } from '@/lib/prospect-actions';
import { Empty, Notice, PageHeader, Segmented } from '@/components/shell/Page';
import ScriptReader, { sectionsOf } from '@/components/calls/ScriptReader';
import MessageList from '@/components/prospect/MessageList';
import TemplateEditorSheet from '@/components/prospect/templates/TemplateEditorSheet';
import { BLANK, pick, seedTemplates } from '@/components/prospect/templates/shared';
import { cn } from '@/lib/utils';

const TABS = [['roteiros', 'Roteiros de ligação'], ['instagram', 'Mensagens do Instagram'], ['whatsapp', 'Mensagens do WhatsApp']];
const STAGES = { instagram: PHASES.filter((p) => !['nao-lead', 'duplicado', 'bloqueado'].includes(p.id)), whatsapp: SDR_STAGES, roteiros: [] };

function Scripts({ conf, scopeIds, onEdit, onNew }) {
  const [people, setPeople] = useState([]);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(null);
  const [err, setErr] = useState('');
  const scopeKey = scopeIds.join(',');
  useEffect(() => {
    if (!scopeKey) return;
    base44.entities.CallQueueItem.filter({ clinic_id: { $in: scopeKey.split(',') } }, 'name', 1000, 0, ['name', 'wa', 'script', 'origin', 'status']).then((r) => setPeople(r.filter((x) => sectionsOf(x.script).length))).catch((e) => setErr(errMsg(e)));
  }, [scopeKey]);

  const needle = q.trim().toLowerCase();
  const hit = (t) => !needle || t.toLowerCase().includes(needle);
  const general = conf.templates.filter((t) => t.kind === 'roteiro' && hit(`${t.name} ${t.notes || ''} ${JSON.stringify(t.sections || '')}`));
  const personal = people.filter((p) => hit(`${p.name} ${JSON.stringify(p.script)}`));
  const all = [...general, ...personal];
  const cur = all.find((x) => x.id === sel) || all[0];
  const mine = cur && !cur.script;

  const Row = ({ x, sub }) => (
    <li><button type="button" aria-current={cur?.id === x.id} onClick={() => setSel(x.id)} className={cn('block w-full rounded-lg px-3 py-2.5 text-left', cur?.id === x.id ? 'bg-accent' : 'hover:bg-accent/60')}><span className="block truncate text-sm font-medium">{x.name}</span>{sub && <span className="block truncate text-xs text-muted-foreground">{sub}</span>}</button></li>
  );
  return (
    <div className="grid gap-6 md:grid-cols-[280px_1fr]">
      <div className="min-w-0">
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar no texto dos roteiros" aria-label="Buscar roteiro" />
        <h2 className="mt-5 px-3 text-[13px] font-medium text-muted-foreground">Gerais</h2>
        <ul className="mt-1">{general.map((x) => <Row key={x.id} x={x} sub={`${sectionsOf(x.sections).length} ${sectionsOf(x.sections).length === 1 ? 'etapa' : 'etapas'}`} />)}</ul>
        <Button variant="ghost" size="sm" className="mt-1" onClick={onNew}><Plus className="mr-1 h-4 w-4" />Novo roteiro</Button>
        {personal.length > 0 && <><h2 className="mt-5 px-3 text-[13px] font-medium text-muted-foreground">Feitos para uma pessoa ({personal.length})</h2><ul className="mt-1 max-h-[45vh] overflow-y-auto">{personal.map((x) => <Row key={x.id} x={x} sub={x.origin} />)}</ul></>}
      </div>
      <div className="min-w-0">
        {err && <div className="mb-3"><Notice>{err}</Notice></div>}
        {!cur ? <Empty title="Nenhum roteiro com esse texto." /> : (
          <article className="surface p-5 md:p-7">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 max-w-prose"><h2 className="text-lg font-semibold">{cur.name}</h2>{cur.notes && <p className="mt-1 text-sm text-muted-foreground">{cur.notes}</p>}</div>
              {mine ? <Button size="sm" variant="outline" onClick={() => onEdit(cur)}><Pencil className="mr-1.5 h-3.5 w-3.5" />Editar</Button> : <Button size="sm" asChild><Link to={`/ligacoes?id=${cur.id}`}>Abrir na fila de ligações</Link></Button>}
            </div>
            <ScriptReader sections={sectionsOf(mine ? cur.sections : cur.script)} id={cur.id} keys />
          </article>
        )}
      </div>
    </div>
  );
}

export default function Library() {
  const { selectedClinicId, scopeIds, isHoldingView, selectedClinic } = useClinic();
  const { toast } = useToast();
  const conf = useProspectConfig(selectedClinicId);
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('aba')) ? params.get('aba') : 'roteiros';
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  if (!selectedClinicId) return <div className="page"><Empty title="Escolha uma empresa para ver os roteiros." /></div>;

  // A biblioteca padrão vem pronta para ler. Na primeira edição ela é copiada para a empresa, e a partir daí o texto é dela.
  const own = async () => {
    const n = await seedTemplates(selectedClinicId, conf.saved, { sdr: conf.cfg.company.voice.split(',')[0].trim(), doctor: conf.cfg.company.persona.replace(/^Dra?\.\s*/i, '') });
    if (!n) return conf.saved;
    const rows = await base44.entities.ProspectTemplate.filter({ clinic_id: selectedClinicId }, 'position', 500);
    await conf.reload();
    return rows;
  };
  const guard = (fn) => async (...a) => { setErr(''); try { await fn(...a); } catch (e) { setErr(errMsg(e)); } };
  const onEdit = guard(async (t) => { const row = String(t.id).startsWith('padrao:') ? (await own()).find((x) => x.code === t.code) : t; if (row) setEdit({ ...BLANK, ...row }); });
  const onNew = guard(async (group) => { const rows = await own(); setEdit({ ...BLANK, position: rows.length + 1, ...(tab === 'roteiros' ? { kind: 'roteiro', group: 'roteiro', channel: 'ligacao' } : { group, channel: tab }) }); });
  const done = async (ok) => { setEdit(null); await conf.reload(); if (ok) toast({ title: ok }); };
  const T = base44.entities.ProspectTemplate;
  const std = edit && DEFAULT_TEMPLATES.find((d) => d.code && d.code === edit.code);

  return (
    <div className="page space-y-6">
      <PageHeader title="Roteiros e mensagens" sub={isHoldingView ? `Biblioteca da ${selectedClinic.name}, usada em todas as empresas desta visão.` : 'O que dizer em cada momento, pronto para ler na ligação ou mandar.'}>
        <Segmented label="Biblioteca" value={tab} onChange={(k) => setParams(k === 'roteiros' ? {} : { aba: k }, { replace: true })} options={TABS} />
      </PageHeader>
      {(err || conf.error) && <Notice>{err || conf.error}</Notice>}
      {tab === 'roteiros' ? <Scripts conf={conf} scopeIds={scopeIds} onEdit={onEdit} onNew={() => onNew()} /> : <MessageList key={tab} channel={tab} templates={conf.templates} onEdit={onEdit} onNew={onNew} />}
      {edit && (
        <TemplateEditorSheet value={edit} clinicId={selectedClinicId} groups={TEMPLATE_GROUPS.filter((g) => (tab === 'roteiros') === (g.id === 'roteiro'))} stages={STAGES[tab]} channels={[tab === 'roteiros' ? 'ligacao' : tab]} builtin={!!std}
          onClose={() => setEdit(null)} onSaved={() => done('Salvo')}
          onDuplicate={guard(async () => { await T.create({ ...pick(edit), name: `${edit.name} (cópia)`, code: undefined, builtin: false, position: conf.saved.length + 1 }); await done('Cópia criada'); })}
          onRemove={guard(async () => { if (window.confirm(`Excluir "${edit.name}"?`)) { await T.delete(edit.id); await done('Excluído'); } })}
          onRestore={guard(async () => { if (std && window.confirm('Voltar ao texto padrão? O texto atual será perdido.')) { await T.update(edit.id, { body: std.body, sections: std.sections || [], notes: std.notes }); await done('Texto padrão de volta'); } })} />
      )}
    </div>
  );
}
