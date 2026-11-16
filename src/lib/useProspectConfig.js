import { useCallback, useEffect, useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { resolveConfig } from '@/lib/prospect';

/**
 * Configuração da Prospecção da empresa (uma linha por empresa) + mensagens padrão.
 * `cfg` já vem com os padrões aplicados; `save(patch)` grava só os blocos alterados.
 */
export function useProspectConfig(clinicId) {
  const [row, setRow] = useState(undefined); // undefined = carregando · null = ainda não configurada
  const [templates, setTemplates] = useState([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!clinicId) return;
    try {
      const [c, t] = await Promise.all([
        base44.entities.ProspectConfig.filter({ clinic_id: clinicId }, undefined, 1),
        base44.entities.ProspectTemplate.filter({ clinic_id: clinicId }, 'position', 500),
      ]);
      setRow(c[0] || null); setTemplates(t); setError('');
    } catch (e) { setError(e.response?.data?.message || e.message); setRow(null); }
  }, [clinicId]);

  useEffect(() => { setRow(undefined); setTemplates([]); load(); }, [load]);

  const cfg = useMemo(() => resolveConfig(row), [row]);

  const save = useCallback(async (patch) => {
    const saved = row?.id
      ? await base44.entities.ProspectConfig.update(row.id, patch)
      : await base44.entities.ProspectConfig.create({ clinic_id: clinicId, ...patch });
    setRow(saved);
    return saved;
  }, [row, clinicId]);

  return { cfg, row, loading: row === undefined, templates, error, reload: load, save };
}
