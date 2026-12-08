import { AtSign, Headset, CircleDollarSign, HeartHandshake } from 'lucide-react';

export const FLOW_ICONS = { AtSign, Headset, CircleDollarSign, HeartHandshake };

// Cor do módulo com transparência (funciona nos temas claro e escuro).
export const tint = (hex, alpha = '1f') => `${hex}${alpha}`;

// Atalhos para as ferramentas completas que já existem (nada se perde: só mudou o caminho até elas).
export const MODULE_TOOLS = {
  social: [{ label: 'Ferramentas da prospecção', to: '/prospect' }, { label: 'Mensagens padrão', to: '/prospect?tab=mensagens' }, { label: 'Verificação da equipe', to: '/prospect?tab=verificacao' }, { label: 'Metas e taxas', to: '/prospect?tab=metas' }, { label: 'Âncoras e mentorados', to: '/prospect?tab=ancoras' }, { label: 'Configurar o módulo', to: '/setup' }],
  atendimento: [{ label: 'Ligações', to: '/prospect?tab=ligacoes' }, { label: 'Diário e envios', to: '/prospect?tab=diario' }, { label: 'Agenda do SDR', to: '/prospect?tab=agenda' }, { label: 'SDR · JP', to: '/prospect?tab=sdr' }, { label: 'Configurar o módulo', to: '/setup' }],
  vendas: [{ label: 'CRM com funis personalizados', to: '/crm' }],
  pos: [{ label: 'Pacientes (lista do CRM)', to: '/crm?view=list&type=patient' }],
};
