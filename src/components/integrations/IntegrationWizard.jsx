import React, { useEffect, useState } from "react";
import { Copy, Check, ExternalLink, Loader2, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { base44 } from "@/api/base44Client";
import { cn } from "@/lib/utils";
import {
  TARGET_FIELDS, extractSheetRef, cleanHeader, suggestMapping, suggestKeyColumn,
  generateToken, webhookUrl, buildAppsScript,
} from "@/lib/sheetIntegration";

const STEPS = ["Compartilhar", "Mapear campos", "Destino", "Tempo real"];

function CopyButton({ text, label = "Copiar" }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button" size="sm" variant="outline"
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000); } catch { /* clipboard blocked */ }
      }}
    >
      {done ? <Check className="w-3.5 h-3.5 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
      {done ? "Copiado" : label}
    </Button>
  );
}

export default function IntegrationWizard({ open, onClose, clinicId, clinicName, integration, onSaved }) {
  const editing = !!integration;
  const [step, setStep] = useState(1);
  const [url, setUrl] = useState("");
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState("");
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [mapping, setMapping] = useState({});
  const [keyColumn, setKeyColumn] = useState("");
  const [name, setName] = useState("");
  const [source, setSource] = useState("");
  const [method, setMethod] = useState("push_pull");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const [syncResult, setSyncResult] = useState(null);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setPreview(null);
    setPreviewError("");
    setSaved(null);
    setSyncResult(null);
    setSaveError("");
    if (integration) {
      setUrl(integration.sheet_url || "");
      setMapping(integration.mapping || {});
      setKeyColumn(integration.unique_key_column || "");
      setName(integration.name || "");
      setSource(integration.default_source || "");
      setMethod(integration.method || "push_pull");
    } else {
      setUrl(""); setMapping({}); setKeyColumn(""); setName(""); setSource(""); setMethod("push_pull");
    }
  }, [open, integration]);

  const readSheet = async () => {
    setPreviewError("");
    const ref = extractSheetRef(url);
    if (!ref.sheetId) { setPreviewError("invalid_url"); return; }
    setLoadingPreview(true);
    try {
      const res = await base44.functions.invoke("sheetSync", { action: "preview", sheet_url: url.trim() });
      const data = res?.data || res;
      if (!data?.ok) { setPreviewError(data?.error || "unknown"); setPreview(null); return; }
      setPreview(data);
      // Keep the saved mapping when editing; suggest one for a fresh sheet.
      const base = integration?.mapping && Object.keys(integration.mapping).length ? integration.mapping : suggestMapping(data.headers);
      const next = {};
      data.headers.forEach((h) => { next[h] = base[h] || ""; });
      setMapping(next);
      setKeyColumn((prev) => prev || suggestKeyColumn(data.headers));
      if (!name) setName(`Formulário — ${clinicName || "planilha"}`);
    } catch (e) {
      setPreviewError("unknown");
    } finally {
      setLoadingPreview(false);
    }
  };

  const hasContactField = ["name", "phone", "instagram", "email"].some((t) => Object.values(mapping).includes(t));

  const save = async () => {
    setSaving(true);
    setSaveError("");
    try {
      const ref = extractSheetRef(url);
      const cleanMapping = {};
      Object.entries(mapping).forEach(([h, t]) => { if (t) cleanMapping[h] = t; });
      const payload = {
        clinic_id: clinicId,
        name: name.trim() || "Planilha conectada",
        sheet_url: url.trim(),
        sheet_id: ref.sheetId,
        gid: ref.gid,
        method,
        status: "active",
        mapping: cleanMapping,
        headers: preview?.headers || integration?.headers || [],
        unique_key_column: keyColumn || "",
        default_source: source.trim() || name.trim(),
      };
      const record = editing
        ? await base44.entities.SheetIntegration.update(integration.id, payload)
        : await base44.entities.SheetIntegration.create({ ...payload, webhook_token: generateToken() });
      const full = { ...(integration || {}), ...record };
      setSaved(full);
      onSaved?.(full);

      if (method !== "push") {
        const res = await base44.functions.invoke("sheetSync", { action: "pull", integration_id: full.id });
        setSyncResult(res?.data || res);
      }
      setStep(4);
    } catch (e) {
      setSaveError(e?.message || "Não foi possível salvar. Tente de novo.");
    } finally {
      setSaving(false);
    }
  };

  const script = saved ? buildAppsScript({ token: saved.webhook_token, endpoint: webhookUrl(), gid: saved.gid }) : "";
  const sample = preview?.sample?.[0] || {};

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? "Editar integração" : "Conectar planilha do Google"}</DialogTitle>
        </DialogHeader>

        <ol className="flex items-center gap-2 text-xs flex-wrap">
          {STEPS.map((s, i) => (
            <li key={s} className={cn("flex items-center gap-1.5 px-2.5 py-1 rounded-full border", step === i + 1 ? "border-primary bg-primary/10 text-primary font-semibold" : step > i + 1 ? "border-success/25 bg-success/10 text-success" : "border-border text-muted-foreground")}>
              <span>{i + 1}</span>{s}
            </li>
          ))}
        </ol>

        {step === 1 && (
          <div className="space-y-4 py-2">
            <div className="rounded-lg bg-muted/50 p-4 text-sm space-y-2">
              <p className="font-semibold">Passo a passo para compartilhar a planilha</p>
              <ol className="list-decimal pl-5 space-y-1 text-muted-foreground">
                <li>Abra a planilha no Google Sheets.</li>
                <li>Clique em <strong>Compartilhar</strong> (canto superior direito).</li>
                <li>Em <strong>Acesso geral</strong>, escolha <strong>"Qualquer pessoa com o link"</strong> e deixe como <strong>Leitor</strong>.</li>
                <li>Copie o link da planilha e cole abaixo. Se a planilha tem várias abas, abra a aba desejada antes de copiar o link.</li>
              </ol>
              <p className="text-xs text-muted-foreground">
                A planilha precisa estar aberta por link só para o assistente ler as colunas e para a conferência a cada 15 minutos.
                Depois de configurado você pode voltar a restringir o acesso — nesse caso só o envio em tempo real (passo 4) continua funcionando.
              </p>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Link da planilha</label>
              <div className="flex gap-2 mt-1">
                <input
                  type="text" value={url} onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none"
                />
                <Button onClick={readSheet} disabled={!url.trim() || loadingPreview}>
                  {loadingPreview ? <Loader2 className="w-4 h-4 animate-spin" /> : "Ler planilha"}
                </Button>
              </div>
            </div>
            {previewError && (
              <div className="flex gap-2 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>
                  {previewError === "invalid_url" && "Esse não parece um link de planilha do Google. Copie o link completo da barra de endereço."}
                  {previewError === "private" && "Não consegui ler a planilha. Confira se ela está compartilhada como \"Qualquer pessoa com o link\" (Leitor) e tente de novo."}
                  {!["invalid_url", "private"].includes(previewError) && "Não consegui ler a planilha agora. Tente de novo em instantes."}
                </span>
              </div>
            )}
            {preview && (
              <div className="flex gap-2 p-3 rounded-lg bg-success/10 text-success text-sm">
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                <span>Planilha lida: {preview.headers.length} colunas e {preview.total} linha(s) de dados.</span>
              </div>
            )}
          </div>
        )}

        {step === 2 && preview && (
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              Diga o que cada coluna significa. As colunas que você não mapear continuam guardadas e aparecem na página
              <strong> Formulários</strong> — só não viram campo do lead.
            </p>
            <div className="rounded-lg border border-border overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-3 py-2 font-semibold">Coluna da planilha</th>
                    <th className="text-left px-3 py-2 font-semibold">Exemplo</th>
                    <th className="text-left px-3 py-2 font-semibold">Campo no CRM</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.headers.map((h) => (
                    <tr key={h} className="border-t border-border align-top">
                      <td className="px-3 py-2 font-medium max-w-[220px]"><span title={h} className="line-clamp-2">{cleanHeader(h)}</span></td>
                      <td className="px-3 py-2 text-muted-foreground max-w-[160px] truncate" title={sample[h] || ""}>{sample[h] || "—"}</td>
                      <td className="px-3 py-2">
                        <select
                          value={mapping[h] || ""}
                          onChange={(e) => setMapping((prev) => ({ ...prev, [h]: e.target.value }))}
                          className="w-full px-2 py-1.5 text-sm rounded-lg border border-border bg-card"
                        >
                          {TARGET_FIELDS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Coluna que identifica cada linha de forma única</label>
              <select value={keyColumn} onChange={(e) => setKeyColumn(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card">
                <option value="">Nenhuma — usar o conteúdo da linha</option>
                {preview.headers.map((h) => <option key={h} value={h}>{cleanHeader(h)}</option>)}
              </select>
              <p className="text-xs text-muted-foreground mt-1">
                É o que impede a mesma resposta de entrar duas vezes (ex.: um ID da resposta). Sem ela, o sistema compara a linha inteira.
              </p>
            </div>
            {!hasContactField && (
              <div className="flex gap-2 p-3 rounded-lg bg-warning/10 text-warning text-sm">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>Mapeie ao menos Nome, Telefone, Instagram ou E-mail para o lead ser identificado.</span>
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4 py-2">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome da integração</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Formulário de qualificação" />
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Origem registrada no lead</label>
              <input type="text" value={source} onChange={(e) => setSource(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder={name || "Ex: Formulário de qualificação"} />
            </div>
            <div className="rounded-lg bg-primary/5 border border-primary/20 p-3 text-sm">
              <p className="font-semibold mb-1">Para onde vão os leads</p>
              <p className="text-muted-foreground">
                Para a aba <strong>Triagem</strong> de <strong>{clinicName}</strong>, sem responsável e sem qualidade definida.
                Quem faz a triagem decide quem vira lead de qual funil e quem é descartado. Se a pessoa já existe no CRM
                (mesmo telefone, Instagram ou e-mail), nenhum cadastro novo é criado — o novo preenchimento é só registrado no histórico dela.
              </p>
            </div>
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Como manter atualizado</label>
              <div className="mt-1 space-y-2">
                {[
                  ["push_pull", "Tempo real + conferência a cada 15 min (recomendado)", "Um script na planilha avisa o sistema na hora; a conferência periódica pega o que ficou para trás."],
                  ["pull", "Só conferência a cada 15 min", "Sem script. Precisa da planilha aberta por link. Pode levar até 15 minutos."],
                  ["push", "Só tempo real (planilha privada)", "Só o script envia; a planilha pode ficar totalmente privada."],
                ].map(([v, t, d]) => (
                  <label key={v} className={cn("flex gap-2 p-2.5 rounded-lg border cursor-pointer", method === v ? "border-primary bg-primary/5" : "border-border")}>
                    <input type="radio" checked={method === v} onChange={() => setMethod(v)} className="mt-1" />
                    <span><span className="text-sm font-medium block">{t}</span><span className="text-xs text-muted-foreground">{d}</span></span>
                  </label>
                ))}
              </div>
            </div>
            {saveError && <p className="text-sm text-destructive">{saveError}</p>}
          </div>
        )}

        {step === 4 && saved && (
          <div className="space-y-4 py-2">
            {syncResult && (
              <div className={cn("p-3 rounded-lg text-sm", syncResult.ok ? "bg-success/10 text-success" : "bg-warning/10 text-warning")}>
                {syncResult.ok
                  ? `Primeira sincronização: ${syncResult.created} lead(s) novo(s) na Triagem${syncResult.duplicates ? `, ${syncResult.duplicates} já existiam no CRM` : ""}${syncResult.errors ? `, ${syncResult.errors} com erro` : ""}.${syncResult.remaining ? ` Ainda faltam ${syncResult.remaining} — clique em "Sincronizar agora" na lista para continuar.` : ""}`
                  : syncResult.message || "Não consegui ler a planilha agora. A conferência automática tenta de novo em 15 minutos."}
              </div>
            )}
            {method === "pull" ? (
              <p className="text-sm text-muted-foreground">Tudo pronto. A planilha será conferida a cada 15 minutos. Você pode fechar.</p>
            ) : (
              <>
                <div className="rounded-lg bg-muted/50 p-4 text-sm space-y-2">
                  <p className="font-semibold">Ativar o envio em tempo real (uma vez só)</p>
                  <ol className="list-decimal pl-5 space-y-1 text-muted-foreground">
                    <li>Copie o código abaixo.</li>
                    <li>Na planilha, abra <strong>Extensões → Apps Script</strong>.</li>
                    <li>Apague o que estiver lá, cole o código e clique em <strong>Salvar</strong> (ícone de disquete).</li>
                    <li>No seletor de funções, escolha <strong>ativarEnvioAutomatico</strong> e clique em <strong>Executar</strong>.</li>
                    <li>O Google vai pedir permissão: <em>Revisar permissões → escolha sua conta → Avançado → Acessar (não seguro) → Permitir</em>. É o seu próprio script, por isso o aviso.</li>
                    <li>Pronto: a cada linha nova, ela chega na Triagem em segundos.</li>
                  </ol>
                </div>
                <div className="relative">
                  <pre className="text-[11px] leading-relaxed bg-primary text-muted-foreground/70 rounded-lg p-3 overflow-auto max-h-56 whitespace-pre">{script}</pre>
                  <div className="absolute top-2 right-2"><CopyButton text={script} label="Copiar código" /></div>
                </div>
                <p className="text-xs text-muted-foreground">
                  O código contém o token secreto desta integração — não compartilhe. Se vazar, exclua a integração e crie outra.
                </p>
                <a href="https://docs.google.com/spreadsheets" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                  <ExternalLink className="w-3.5 h-3.5" /> Abrir o Google Sheets
                </a>
              </>
            )}
          </div>
        )}

        <DialogFooter>
          {step > 1 && step < 4 && <Button variant="outline" onClick={() => setStep(step - 1)}>Voltar</Button>}
          {step === 1 && <Button variant="outline" onClick={onClose}>Cancelar</Button>}
          {step === 1 && <Button disabled={!preview} onClick={() => setStep(2)}>Continuar</Button>}
          {step === 2 && <Button disabled={!hasContactField} onClick={() => setStep(3)}>Continuar</Button>}
          {step === 3 && <Button disabled={saving || !name.trim()} onClick={save}>{saving ? "Salvando e sincronizando…" : "Salvar e ativar"}</Button>}
          {step === 4 && <Button onClick={onClose}>Concluir</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
