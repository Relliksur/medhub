// Biblioteca de mensagens do SDR · WhatsApp: kanban por estágio do funil de qualificação, mais uma
// lista à parte para os roteiros de ligação (que não têm estágio fixo — são por cenário da ligação).
import React, { useMemo, useState } from 'react';
import { Phone, Plus } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { SDR_STAGES } from '@/lib/sdr';
import { TEMPLATE_GROUPS, DEFAULT_TEMPLATES } from '@/lib/prospect-defaults';
import MessageLibraryBoard from './templates/MessageLibraryBoard';
import TemplateEditorSheet from './templates/TemplateEditorSheet';
import { BLANK, errMsg, pick } from './templates/shared';

const GROUPS = TEMPLATE_GROUPS.filter((g) => g.id === 'sdr');

function RoteirosSection({ clinicId, templates, onChanged }) {
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const roteiros = useMemo(() => templates.filter((t) => t.kind === 'roteiro'), [templates]);

  const remove = async (t) => { if (!window.confirm(`Excluir "${t.name}"?`)) return; try { await base44.entities.ProspectTemplate.delete(t.id); setEdit(null); await onChanged?.(); } catch (e) { setErr(errMsg(e)); } };
  const duplicate = async (t) => { try { await base44.entities.ProspectTemplate.create({ ...pick(t), name: `${t.name} (cópia)`, builtin: false, position: templates.length + 1 }); setEdit(null); await onChanged?.(); } catch (e) { setErr(errMsg(e)); } };
  const restore = async (t) => {
    const d = DEFAULT_TEMPLATES.find((x) => x.code === t.code);
    if (!d || !window.confirm(`Voltar "${t.code}" ao padrão? O seu texto atual será perdido.`)) return;
    try { await base44.entities.ProspectTemplate.update(t.id, { sections: d.sections || [] }); setEdit(null); await onChanged?.(); } catch (e) { setErr(errMsg(e)); }
  };

  return (
    <section className="mt-5">
      <header className="mb-2 flex items-center gap-2 px-1">
        <h3 className="text-sm font-semibold">Roteiros de ligação</h3>
        <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{roteiros.length}</span>
      </header>
      {err && <p className="mx-1 mb-2 rounded-md bg-rose-50 p-2 text-sm text-rose-700">{err}</p>}
      <ul className="mx-1 divide-y divide-border rounded-xl border border-border bg-card">
        {roteiros.map((t) => (
          <li key={t.id} className={`flex cursor-pointer items-start gap-3 p-3 hover:bg-muted/40 ${t.active === false ? 'opacity-50' : ''}`} onClick={() => setEdit({ ...BLANK, ...t })}>
            <Phone className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {t.code && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">{t.code}</span>}
                {t.name}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">{(t.sections || []).length} etapas do roteiro{t.notes ? ` · ${t.notes}` : ''}</div>
            </div>
          </li>
        ))}
        {roteiros.length === 0 && <li className="p-6 text-center text-sm text-muted-foreground">Nenhum roteiro ainda.</li>}
      </ul>
      <button type="button" onClick={() => setEdit({ ...BLANK, kind: 'roteiro', group: 'roteiro', channel: 'ligacao', position: templates.length + 1 })}
        className="mx-1 mt-2 flex w-64 items-center justify-center gap-1 rounded-lg border border-dashed border-border py-2 text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground">
        <Plus className="h-3 w-3" />Novo roteiro
      </button>
      {edit && (
        <TemplateEditorSheet value={edit} clinicId={clinicId} groups={[{ id: 'roteiro', nome: 'Roteiros de ligação' }]} stages={[]} channels={['ligacao']}
          builtin={DEFAULT_TEMPLATES.some((d) => d.code === edit.code)}
          onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await onChanged?.(); }}
          onDuplicate={() => duplicate(edit)} onRemove={() => remove(edit)} onRestore={() => restore(edit)} />
      )}
    </section>
  );
}

export default function SdrMessageLibraryTab({ clinicId, templates, cfg, onChanged }) {
  const names = { sdr: (cfg.company.voice || '').split(',')[0].trim() || 'Rubens', doctor: (cfg.company.persona || '').replace(/^Dra?\.\s*/i, '') || 'Adriano Scaff' };
  return (
    <div className="flex flex-col">
      <MessageLibraryBoard
        clinicId={clinicId} templates={templates} names={names} onChanged={onChanged}
        groups={GROUPS} stages={SDR_STAGES} channels={['whatsapp']} defaultKind="msg"
        emptyHint='Nenhuma mensagem ainda. Use "Carregar biblioteca padrão" para começar com as mensagens de SDR das skills e edite do seu jeito.'
      />
      <RoteirosSection clinicId={clinicId} templates={templates} onChanged={onChanged} />
    </div>
  );
}
