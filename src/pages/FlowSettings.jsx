import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, Loader2, RotateCcw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { base44 } from "@/api/base44Client";
import { useClinic } from "@/lib/ClinicContext";
import { MODULES, MODULE_ORDER, licenseOf, resolveModules } from "@/lib/flow";
import { FLOW_ICONS, tint } from "@/components/flow/icons";

/** Módulos e etapas: liga/desliga cada módulo da empresa e renomeia as etapas dos quadros. */
export default function FlowSettings() {
  const { selectedClinic, isMaster, clinicRole, reload } = useClinic();
  const [lic, setLic] = useState({});
  const [names, setNames] = useState({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!selectedClinic) return;
    setLic(licenseOf(selectedClinic));
    const mods = resolveModules(selectedClinic);
    setNames(Object.fromEntries(MODULE_ORDER.map((k) => [k, Object.fromEntries(mods[k].columns.map((c) => [c.id, c.nome === c.base ? "" : c.nome]))])));
  }, [selectedClinic?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isMaster && clinicRole !== "admin") return <div className="p-10 text-center text-muted-foreground"><ShieldAlert className="mx-auto mb-2 h-8 w-8" />Só quem administra a empresa altera módulos e etapas.</div>;
  if (!selectedClinic) return <div className="p-10 text-center text-muted-foreground">Selecione uma empresa para configurar o fluxo comercial.</div>;

  const save = async () => {
    setSaving(true); setError(""); setSaved(false);
    try {
      const stage_names = {};
      for (const k of MODULE_ORDER) {
        const row = Object.fromEntries(Object.entries(names[k] || {}).map(([id, v]) => [id, String(v || "").trim()]).filter(([, v]) => v));
        if (Object.keys(row).length) stage_names[k] = row;
      }
      const settings = selectedClinic.settings || {};
      await base44.entities.Organization.update(selectedClinic.id, {
        settings: {
          ...settings,
          modules: { ...(settings.modules || {}), ...Object.fromEntries(MODULE_ORDER.map((k) => [MODULES[k].license, !!lic[k]])) },
          flow: { ...(settings.flow || {}), stage_names },
        },
      });
      setSaved(true); setTimeout(() => setSaved(false), 3000);
      await reload();
    } catch (e) { setError(e.response?.data?.message || e.message); } finally { setSaving(false); }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
      <header>
        <Link to="/config" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Configurações</Link>
        <h1 className="font-heading text-xl font-bold">Módulos e etapas · {selectedClinic.name}</h1>
        <p className="text-sm text-muted-foreground">Cada módulo funciona sozinho. Ligue só os que a empresa usa e dê às etapas os nomes que ela usa no dia a dia. Deixar o nome vazio volta ao padrão.</p>
      </header>

      {MODULE_ORDER.map((k) => {
        const M = MODULES[k];
        const Icon = FLOW_ICONS[M.icon];
        return (
          <section key={k} className="rounded-xl border border-border bg-card p-4" style={{ borderTop: `3px solid ${M.color}` }}>
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 place-items-center rounded-lg" style={{ backgroundColor: tint(M.color), color: M.color }}><Icon className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1"><h2 className="font-semibold">{M.name}</h2><p className="text-xs text-muted-foreground">{M.desc}</p></div>
              <label className="flex items-center gap-2 text-sm"><span className="text-muted-foreground">{lic[k] ? "Contratado" : "Desligado"}</span><Switch checked={!!lic[k]} onCheckedChange={(v) => setLic({ ...lic, [k]: v })} aria-label={`Módulo ${M.name}`} /></label>
            </div>
            {!lic[k] && <p className="mt-2 text-xs text-muted-foreground">Desligado: some do menu e as fichas continuam guardadas. {M.next ? `Quem chega ao fim de ${M.name} fica na lista de ganhos, para exportar.` : ""}</p>}
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {M.columns.map((c) => (
                <label key={c.id} className="text-xs text-muted-foreground">
                  {c.nome}{c.kind === "win" ? " (ganho: passa para a próxima fase)" : c.kind === "side" ? " (fora do funil)" : ""}
                  <div className="mt-1 flex items-center gap-1">
                    <Input value={names[k]?.[c.id] || ""} placeholder={c.nome} onChange={(e) => setNames({ ...names, [k]: { ...names[k], [c.id]: e.target.value } })} />
                    {names[k]?.[c.id] && <button type="button" title="Voltar ao padrão" aria-label="Voltar ao padrão" className="rounded p-1.5 text-muted-foreground hover:bg-muted" onClick={() => setNames({ ...names, [k]: { ...names[k], [c.id]: "" } })}><RotateCcw className="h-3.5 w-3.5" /></button>}
                  </div>
                </label>
              ))}
            </div>
          </section>
        );
      })}

      {error && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      <div className="sticky bottom-0 -mx-4 flex items-center gap-3 border-t border-border bg-background/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
        <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar"}</Button>
        {saved && <span className="flex items-center gap-1 text-sm text-emerald-600"><Check className="h-4 w-4" />Salvo</span>}
        <span className="text-xs text-muted-foreground">Sem cobrança automática por módulo, por enquanto: é só liga e desliga.</span>
      </div>
    </div>
  );
}
