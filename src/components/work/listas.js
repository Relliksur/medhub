import { useMemo } from 'react';
import { useFlow } from '@/lib/FlowContext';

/** Produtos e responsáveis que já aparecem nas fichas (os mais usados primeiro): viram sugestão nos campos. */
export function useListas() {
  const { leads, mentees } = useFlow();
  return useMemo(() => {
    const conta = (l) => [...l.reduce((m, x) => { const k = String(x || '').trim(); return k && k.length < 40 ? m.set(k, (m.get(k) || 0) + 1) : m; }, new Map())].sort((a, b) => b[1] - a[1]).map((x) => x[0]).slice(0, 20);
    return { produtos: conta([...(leads || []).map((l) => l.sdr_product), ...(mentees || []).map((m) => m.product)]), closers: conta((leads || []).map((l) => l.sdr_closer).filter((c) => !/definir/i.test(c || ''))) };
  }, [leads, mentees]);
}
