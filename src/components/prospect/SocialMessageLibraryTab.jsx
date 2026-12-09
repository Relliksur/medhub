// Biblioteca de mensagens do Social Selling (Instagram): kanban por etapa da sequência de ativação/
// follow-up/direcionamento. Separada da biblioteca do SDR porque a forma de enviar é outra (manual,
// sem template oficial) e as etapas também são outras.
import React from 'react';
import { PHASES } from '@/lib/prospect';
import { TEMPLATE_GROUPS } from '@/lib/prospect-defaults';
import MessageLibraryBoard from './templates/MessageLibraryBoard';

const SOCIAL_STAGE_IDS = ['ativacao', 'fu-ativacao-1', 'fu-ativacao-2', 'mapeamento', 'fu-mapeamento-1', 'fu-mapeamento-2', 'direcionamento', 'fu-direcionamento-1', 'follow-infinito', 'whatsapp'];
const STAGES = SOCIAL_STAGE_IDS.map((id) => PHASES.find((p) => p.id === id)).filter(Boolean);
const GROUPS = TEMPLATE_GROUPS.filter((g) => !['sdr', 'roteiro'].includes(g.id));

export default function SocialMessageLibraryTab({ clinicId, templates, cfg, onChanged }) {
  const names = { sdr: (cfg.company.voice || '').split(',')[0].trim() || 'Rubens', doctor: (cfg.company.persona || '').replace(/^Dra?\.\s*/i, '') || 'Adriano Scaff' };
  return (
    <MessageLibraryBoard
      clinicId={clinicId} templates={templates} names={names} onChanged={onChanged}
      groups={GROUPS} stages={STAGES} channels={['instagram', 'whatsapp']} defaultKind="msg"
      emptyHint='Nenhuma mensagem ainda. Use "Carregar biblioteca padrão" para começar com as mensagens das skills (ativação, mapeamento, direcionamento, follow-ups, objeções) e edite do seu jeito.'
    />
  );
}
