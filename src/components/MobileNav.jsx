import React, { Fragment, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, MessageSquarePlus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useClinic } from '@/lib/ClinicContext';
import { usePermissions } from '@/lib/permissions';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { isActive, navFor } from '@/components/shell/nav';

const cell = 'flex min-w-0 flex-1 flex-col items-center gap-1 py-2 text-[11px]';

/** Celular: o dia a dia à mão, "Contar" no meio e o resto em "Mais". */
export default function MobileNav({ onTalk }) {
  const { pathname } = useLocation();
  const { can } = usePermissions();
  const { selectedClinic, isMaster } = useClinic();
  const [open, setOpen] = useState(false);
  if (isMaster && !selectedClinic) return null;
  const sections = navFor({ clinic: selectedClinic, can: (m) => can(m, 'view') });
  const main = (sections.find((s) => s.id === 'dia')?.items || []).slice(0, 4);
  const contar = <button type="button" onClick={onTalk} aria-label="O que aconteceu?" className={cn(cell, 'text-foreground')}><span className="-mt-0.5 grid h-6 w-11 place-items-center rounded-full bg-primary text-primary-foreground"><MessageSquarePlus className="h-4 w-4" strokeWidth={2} /></span>Contar</button>;
  const inMain = main.some((i) => isActive(pathname, i.path));
  return (
    <>
      <nav aria-label="Navegação" className="flex shrink-0 border-t border-border bg-sidebar pb-[env(safe-area-inset-bottom)] md:hidden">
        {main.map(({ label, icon: Icon, path }, i) => {
          const active = isActive(pathname, path);
          return <Fragment key={path}>{onTalk && i === 2 && contar}<Link to={path} aria-current={active ? 'page' : undefined} className={cn(cell, active ? 'font-medium text-foreground' : 'text-muted-foreground')}><Icon className={cn('h-5 w-5', active && 'text-primary')} strokeWidth={1.75} />{label}</Link></Fragment>;
        })}
        {onTalk && main.length < 3 && contar}
        <button type="button" onClick={() => setOpen(true)} className={cn(cell, inMain ? 'text-muted-foreground' : 'font-medium text-foreground')}><Menu className={cn('h-5 w-5', !inMain && 'text-primary')} strokeWidth={1.75} />Mais</button>
      </nav>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl md:hidden">
          <SheetHeader><SheetTitle>Ir para</SheetTitle></SheetHeader>
          <div className="mt-4 space-y-5">
            {sections.filter((s) => s.id !== 'dia').map((s) => (
              <div key={s.id}>
                <p className="mb-1 text-xs text-muted-foreground">{s.label}</p>
                <div className="grid grid-cols-2 gap-2">
                  {s.items.map(({ label, icon: Icon, path }) => <Link key={path} to={path} onClick={() => setOpen(false)} className="flex h-12 items-center gap-2.5 rounded-lg border border-border bg-card px-3 text-sm"><Icon className="h-[18px] w-[18px] text-muted-foreground" strokeWidth={1.75} />{label}</Link>)}
                </div>
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
