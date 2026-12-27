import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Building2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { useClinic } from '@/lib/ClinicContext';
import { Empty, PageHeader } from '@/components/shell/Page';

const STATUS = { onboarding: 'em implantação', suspended: 'suspensa' };

/** Entrada do master: escolher uma holding inteira ou uma empresa. A escolha fica guardada para a próxima visita. */
export default function MasterDashboard() {
  const { holdings, clinics, loading, selectHolding, selectClinic } = useClinic();
  const navigate = useNavigate();
  const [members, setMembers] = useState([]);
  useEffect(() => { base44.entities.ClinicMember.list('email', 2000).then(setMembers).catch(() => setMembers([])); }, []);
  const go = (fn) => { fn(); navigate('/'); };
  const people = (ids) => { const n = new Set(members.filter((m) => ids.includes(m.organization_id) && m.status === 'active').map((m) => m.email)).size; return `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`; };
  return (
    <div className="page max-w-4xl space-y-6">
      <PageHeader title="Onde você quer entrar?" sub="Entre na holding para ver todas as empresas dela juntas, ou em uma empresa só."><Button variant="outline" asChild><Link to="/holdings">Gerenciar empresas</Link></Button></PageHeader>
      {!loading && holdings.length === 0 && <Empty title="Nenhuma empresa cadastrada ainda."><Link className="underline underline-offset-4" to="/holdings">Cadastrar a primeira</Link></Empty>}
      <div className="space-y-5">
        {holdings.map((h) => {
          const list = clinics.filter((c) => c.holding_id === h.id);
          return (
            <section key={h.id} className="surface overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 p-5">
                <div><h2 className="text-lg font-semibold">{h.name}</h2><p className="text-sm text-muted-foreground">{list.length} {list.length === 1 ? 'empresa' : 'empresas'}, {people(list.map((c) => c.id))}</p></div>
                {list.length > 0 && <Button onClick={() => go(() => selectHolding(h.id))}>Entrar na holding<ArrowRight className="h-4 w-4" /></Button>}
              </div>
              <ul className="divide-y divide-border border-t border-border">
                {list.map((c) => (
                  <li key={c.id}><button type="button" onClick={() => go(() => selectClinic(c))} className="flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-accent/60"><Building2 className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate text-sm font-medium">{c.name}{STATUS[c.status] && <span className="font-normal text-muted-foreground"> ({STATUS[c.status]})</span>}</span><span className="text-xs text-muted-foreground">{people([c.id])}</span><ArrowRight className="h-4 w-4 text-muted-foreground" /></button></li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
