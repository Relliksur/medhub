import { AtSign, Headset, CircleDollarSign, HeartHandshake } from 'lucide-react';

export const FLOW_ICONS = { AtSign, Headset, CircleDollarSign, HeartHandshake };

// Cor do módulo com transparência (funciona nos temas claro e escuro).
export const tint = (hex, alpha = '1f') => `${hex}${alpha}`;

// Atalhos para as ferramentas completas que já existem (nada se perde: só mudou o caminho até elas).
export const MODULE_TOOLS = {
  social: [{ label: 'Mensagens prontas', to: '/biblioteca?aba=instagram' }, { label: 'Metas e taxas', to: '/prospect?tab=metas' }, { label: 'Verificação da equipe', to: '/prospect?tab=verificacao' }, { label: 'Âncoras e mentorados', to: '/prospect?tab=ancoras' }, { label: 'Lista completa e exportação', to: '/prospect?tab=funil' }, { label: 'Configurar o módulo', to: '/setup' }],
  atendimento: [{ label: 'Fila de ligações', to: '/ligacoes' }, { label: 'Mensagens prontas', to: '/biblioteca?aba=whatsapp' }, { label: 'Números do formulário', to: '/prospect?tab=sdr' }, { label: 'Configurar o módulo', to: '/setup' }],
  vendas: [{ label: 'CRM com funis personalizados', to: '/crm' }],
  pos: [{ label: 'Pacientes (lista do CRM)', to: '/crm?view=list&type=patient' }],
};
