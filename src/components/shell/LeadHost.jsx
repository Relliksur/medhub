import React, { useMemo } from 'react';
import LeadSheet from '@/components/prospect/LeadSheet';
import { personTabs } from '@/components/flow/PersonTabs';
import { useLeadHost } from '@/lib/FlowContext';
import { placement } from '@/lib/flow';

/** A ficha da pessoa, aberta por cima de qualquer tela (busca, Início, ligações, conversas). */
export default function LeadHost() {
  const { lead, openLead, menteeHandles, reload, cfg, conf, lic, mods } = useLeadHost();
  const tabs = useMemo(() => personTabs({ lic, mods }), [lic, mods]);
  if (!lead) return null;
  const at = placement(lead, lic, undefined, mods);
  return (
    <LeadSheet lead={lead} menteeHandles={menteeHandles} onClose={() => openLead(null)} onChanged={reload} cfg={cfg} templates={conf.templates} tabs={tabs}
      statusLabel={at ? `${mods[at.module].name} · ${mods[at.module].byCol[at.col]?.nome}` : null} initialTab={at?.module || 'social'} />
  );
}
