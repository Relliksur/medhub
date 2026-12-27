import React from 'react';
import { cn } from '@/lib/utils';

/** Marca só em tipo (decisão da identidade): Fraunces no nome, sem símbolo. */
export default function Logo({ compact = false, className }) {
  if (compact) return <span className={cn('font-display text-xl font-semibold leading-none text-primary', className)} aria-label="RubroCRM">R</span>;
  return (
    <span className={cn('font-display text-[21px] font-semibold leading-none tracking-tight', className)}>
      Rubro<span className="ml-1 align-[2px] font-body text-[11px] font-medium tracking-normal text-muted-foreground">CRM</span>
    </span>
  );
}
