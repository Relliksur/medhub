// Peças compartilhadas pelas duas bibliotecas de mensagens (Social e SDR): CRUD do ProspectTemplate,
// formato do registro em branco e a função que carrega a biblioteca padrão (usada aqui e em Setup.jsx).
import { base44 } from '@/api/base44Client';
import { missingDefaults, personalize } from '@/lib/prospect-templates';

export const CHANNELS = { instagram: 'Instagram', whatsapp: 'WhatsApp', ligacao: 'Ligação' };
export const BLANK = { code: '', kind: 'msg', group: 'ativacao', channel: 'instagram', name: '', body: '', sections: [], phase: '', notes: '', active: true };

export const pick = (t) => ({ clinic_id: t.clinic_id, code: t.code, kind: t.kind, group: t.group, channel: t.channel, name: t.name, body: t.body, sections: t.sections || [], phase: t.phase, notes: t.notes, active: t.active !== false });

export const errMsg = (e) => e.response?.data?.message || e.message;

/** Cria as mensagens padrão que a empresa ainda não tem (pelo código). Devolve quantas criou. */
export async function seedTemplates(clinicId, existing, names = {}) {
  const { DEFAULT_TEMPLATES } = await import('@/lib/prospect-defaults');
  const miss = missingDefaults(DEFAULT_TEMPLATES, existing).map((t, i) => ({
    ...t, clinic_id: clinicId, body: personalize(t.body, names),
    sections: (t.sections || []).map((s) => ({ ...s, x: personalize(s.x, names) })), position: (existing?.length || 0) + i + 1,
  }));
  if (miss.length) await base44.entities.ProspectTemplate.bulkCreate(miss);
  return miss.length;
}
