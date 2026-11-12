// Metadados das entidades (gerados de base44/entities/*.jsonc por scripts/gen-schema.mjs).
import raw from "./generated/entities.json" with { type: "json" };

export type FieldKind = "text" | "number" | "bool" | "json";

export interface FieldMeta {
  kind: FieldKind;
  enum?: string[];
  required?: boolean;
  default?: unknown;
}

export interface EntityMeta {
  fields: Record<string, FieldMeta>;
  required: string[];
  rls: Record<string, unknown> | null;
}

export const META = raw as unknown as Record<string, EntityMeta>;

// Colunas que existem em toda tabela.
export const SYSTEM_FIELDS = ["id", "created_date", "updated_date", "created_by"] as const;

export function entityNames(): string[] {
  return Object.keys(META);
}

export function hasEntity(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(META, name);
}

export function isColumn(entity: string, col: string): boolean {
  const m = META[entity];
  if (!m) return false;
  return (SYSTEM_FIELDS as readonly string[]).includes(col) || Object.prototype.hasOwnProperty.call(m.fields, col);
}
