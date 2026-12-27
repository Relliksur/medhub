import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { accountsMap } from '@/lib/prospect';
import { useFlow } from '@/lib/FlowContext';
import { errMsg } from '@/lib/prospect-actions';
import { Empty, Notice, PageHeader, Segmented } from '@/components/shell/Page';
import FunnelTab from '@/components/prospect/FunnelTab';
import MetricsTab from '@/components/prospect/MetricsTab';
import AnchorsTab from '@/components/prospect/AnchorsTab';
import SdrTab from '@/components/prospect/SdrTab';
import VerifyTab from '@/components/prospect/VerifyTab';

const TABS = [['metas', 'Metas e taxas'], ['verificacao', 'Verificação da equipe'], ['funil', 'Lista completa'], ['sdr', 'Números do formulário'], ['ancoras', 'Âncoras e mentorados']];
// endereços antigos que viraram telas próprias
const MOVED = { hoje: '/', ligacoes: '/ligacoes', diario: '/diario', agenda: '/schedule', mensagens: '/biblioteca?aba=instagram', 'mensagens-social': '/biblioteca?aba=instagram', 'mensagens-sdr': '/biblioteca?aba=whatsapp' };

/** Análises e listas de apoio da prospecção. O trabalho do dia fica no Início, em Conversas e em Ligações. */
export default function Prospect() {
  const { clinicId, clinic, cfg, leads, mentees, error, reload, openLead } = useFlow();
  const [params, setParams] = useSearchParams();
  const [anchors, setAnchors] = useState([]);
  const [account, setAccount] = useState('');
  const [err, setErr] = useState('');
  const asked = params.get('tab');
  const tab = TABS.some(([k]) => k === asked) ? asked : 'metas';

  const loadAnchors = useCallback(() => { if (clinicId) base44.entities.ProspectAnchor.filter({ clinic_id: clinicId }, 'source', 500).then(setAnchors).catch((e) => setErr(errMsg(e))); }, [clinicId]);
  useEffect(() => { if (tab === 'ancoras') loadAnchors(); }, [tab, loadAnchors]);

  if (MOVED[asked]) return <Navigate to={MOVED[asked]} replace />;
  if (!clinicId) return <div className="page"><Empty title="Escolha uma empresa para ver a prospecção." /></div>;
  const mine = (leads || []).filter((l) => l.clinic_id === clinicId);
  return (
    <div className="page space-y-6">
      <PageHeader title="Resultados da prospecção" sub={clinic?.name}>
        <select className="native-select w-auto" value={account} onChange={(e) => setAccount(e.target.value)} aria-label="Conta do Instagram">
          <option value="">Todas as contas</option>
          {Object.entries(accountsMap(cfg)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </PageHeader>
      <Segmented label="O que ver" value={tab} onChange={(k) => setParams({ tab: k }, { replace: true })} options={TABS} />
      {(error || err) && <Notice>{error || err}</Notice>}
      {!leads && !error ? <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" /> : (
        <>
          {tab === 'metas' && <MetricsTab clinicId={clinicId} accountFilter={account} cfg={cfg} />}
          {tab === 'verificacao' && <VerifyTab clinicId={clinicId} cfg={cfg} leads={mine} onOpen={openLead} />}
          {tab === 'funil' && <FunnelTab leads={mine} clinicId={clinicId} accountFilter={account} onOpen={openLead} onCreated={reload} cfg={cfg} />}
          {tab === 'sdr' && <SdrTab leads={mine} cfg={cfg} onOpen={openLead} onChanged={reload} />}
          {tab === 'ancoras' && <AnchorsTab anchors={anchors} mentees={(mentees || []).filter((m) => m.clinic_id === clinicId)} clinicId={clinicId} onChanged={() => { loadAnchors(); reload(); }} />}
        </>
      )}
    </div>
  );
}
