import { useCallback, useEffect, useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { resolveConfig } from '@/lib/prospect';
import { DEFAULT_TEMPLATES } from '@/lib/prospect-defaults';

const BUILTIN = DEFAULT_TEMPLATES.map((t) => ({ ...t, id: `padrao:${t.code}` }));

/**
 * Configuração da Prospecção da empresa (uma linha por empresa) + mensagens padrão.
 * `cfg` já vem com os padrões aplicados; `save(patch)` grava só os blocos alterados.
 */
export function useProspectConfig(clinicId) {
  const [row, setRow] = useState(undefined); // undefined = carregando · null = ainda não configurada
  const [saved, setSaved] = useState([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!clinicId) return;
    try {
      const [c, t] = await Promise.all([
        base44.entities.ProspectConfig.filter({ clinic_id: clinicId }, undefined, 1),
        base44.entities.ProspectTemplate.filter({ clinic_id: clinicId }, 'position', 500),
      ]);
      setRow(c[0] || null); setSaved(t); setError('');
    } catch (e) { setError(e.response?.data?.message || e.message); setRow(null); }
  }, [clinicId]);

  useEffect(() => { setRow(undefined); setSaved([]); load(); }, [load]);

  const cfg = useMemo(() => resolveConfig(row), [row]);

  const save = useCallback(async (patch) => {
    const next = row?.id
      ? await base44.entities.ProspectConfig.update(row.id, patch)
      : await base44.entities.ProspectConfig.create({ clinic_id: clinicId, ...patch });
    setRow(next);
    return next;
  }, [row, clinicId]);

  // enquanto a empresa não grava a própria biblioteca, as telas usam a padrão (por tipo: roteiro e mensagem)
  const templates = useMemo(() => ['msg', 'roteiro'].flatMap((k) => { const own = saved.filter((t) => t.kind === k); return own.length ? own : BUILTIN.filter((t) => t.kind === k); }), [saved]);

  return { cfg, row, loading: row === undefined, templates, saved, error, reload: load, save };
}
