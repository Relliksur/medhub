import React, { useState, useMemo, useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Upload, Download, FileSpreadsheet, CheckCircle2, AlertTriangle, Loader2, X } from "lucide-react";
import { parseSpreadsheetFile, downloadBlob, toCsv } from "@/lib/spreadsheetParser";
import { buildTargetFields, autoMatchColumns, BUILTIN_FIELDS, IGNORE_FIELD, NEW_CUSTOM_FIELD } from "@/lib/importMatcher";
import { invertMapping, runImport, buildTemplateRows, slugifyFieldName } from "@/lib/crmImport";
import { useCrmStore } from "@/lib/crmStore";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { useClinic } from "@/lib/ClinicContext";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";

const sampleValues = (rows, index) => {
  const seen = [];
  for (const row of rows) {
    const v = (row[index] || "").toString().trim();
    if (v && !seen.includes(v)) seen.push(v);
    if (seen.length >= 2) break;
  }
  return seen;
};

export default function ImportLeadsModal({ open, onClose }) {
  const store = useCrmStore();
  const { selectedClinicId } = useClinic();
  const members = useTeamMembers(selectedClinicId);
  const customFields = store.getCustomFields();
  const pipelines = store.getPipelines();
  const contacts = store.getContacts();

  const [step, setStep] = useState("upload");
  const [dragOver, setDragOver] = useState(false);
  const [parseError, setParseError] = useState("");
  const [headers, setHeaders] = useState([]);
  const [rows, setRows] = useState([]);
  const [mapping, setMapping] = useState({});
  const [newFieldLabels, setNewFieldLabels] = useState({});
  const [pipelineId, setPipelineId] = useState("");
  const [stageId, setStageId] = useState("");
  const [defaultType, setDefaultType] = useState("lead");
  const [defaultQuality, setDefaultQuality] = useState("bronze");
  const [duplicateMode, setDuplicateMode] = useState("skip");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [result, setResult] = useState(null);
  const fileInputRef = useRef(null);

  const targetFields = useMemo(() => buildTargetFields(customFields), [customFields]);

  const existingByPhone = useMemo(() => {
    const m = new Map();
    contacts.forEach(c => {
      const digits = (c.phone || "").replace(/\D/g, "");
      if (digits) m.set(digits, c);
    });
    return m;
  }, [contacts]);

  const existingByInstagram = useMemo(() => {
    const m = new Map();
    contacts.forEach(c => {
      const handle = (c.instagram || "").trim().replace(/^@+/, "").toLowerCase();
      if (handle) m.set(handle, c);
    });
    return m;
  }, [contacts]);

  useEffect(() => {
    if (open && pipelines.length > 0 && !pipelineId) setPipelineId((pipelines.find(p => !p.is_triage) || pipelines[0]).id);
  }, [open, pipelines, pipelineId]);

  useEffect(() => {
    if (!pipelineId) return;
    const stages = store.getStages(pipelineId);
    setStageId(prev => (stages.find(s => s.id === prev) ? prev : (stages[0]?.id || "")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pipelineId]);

  const resetAll = () => {
    setStep("upload");
    setParseError("");
    setHeaders([]);
    setRows([]);
    setMapping({});
    setNewFieldLabels({});
    setDuplicateMode("skip");
    setResult(null);
    setProgress({ done: 0, total: 0 });
  };

  const handleClose = () => {
    resetAll();
    onClose?.();
  };

  const handleFile = async (file) => {
    if (!file) return;
    setParseError("");
    try {
      const { headers: h, rows: r } = await parseSpreadsheetFile(file);
      if (h.length === 0 || r.length === 0) {
        setParseError("Não encontramos dados nessa planilha. A primeira linha precisa ter os títulos das colunas.");
        return;
      }
      setHeaders(h);
      setRows(r);
      setMapping(autoMatchColumns(h, targetFields));
      setStep("mapping");
    } catch (err) {
      console.error("Failed to parse spreadsheet:", err);
      setParseError("Não foi possível ler esse arquivo. Use .csv, .xlsx ou .xls.");
    }
  };

  const handleMapChange = (index, value) => {
    setMapping(prev => {
      const next = { ...prev, [index]: value };
      if (value !== IGNORE_FIELD && value !== NEW_CUSTOM_FIELD) {
        Object.keys(next).forEach(i => { if (Number(i) !== index && next[i] === value) next[i] = IGNORE_FIELD; });
      }
      return next;
    });
    if (value === NEW_CUSTOM_FIELD) {
      setNewFieldLabels(prev => ({ ...prev, [index]: prev[index] || headers[index] || "" }));
    }
  };

  const mappedTargets = Object.values(mapping);
  const hasName = mappedTargets.includes("name");
  const hasPhone = mappedTargets.includes("phone");
  const hasInstagram = mappedTargets.includes("instagram");
  const pendingNewFieldLabels = Object.entries(mapping).every(
    ([i, v]) => v !== NEW_CUSTOM_FIELD || (newFieldLabels[i] || "").trim()
  );
  // Instagram alone can stand in for both Nome (a name is derived from the handle) and Telefone.
  const canProceedFromMapping = (hasName || hasInstagram) && (hasPhone || hasInstagram) && pendingNewFieldLabels;

  const handleProceedFromMapping = () => {
    if (!canProceedFromMapping) return;
    const existingNames = customFields.map(cf => cf.name);
    const resolved = { ...mapping };
    Object.entries(mapping).forEach(([index, target]) => {
      if (target === NEW_CUSTOM_FIELD) {
        const label = (newFieldLabels[index] || headers[index] || "Campo").trim();
        const name = slugifyFieldName(label, existingNames);
        existingNames.push(name);
        store.addCustomField({ name, label, type: "text", entity_type: "lead", show_on_card: false });
        resolved[index] = `custom:${name}`;
      }
    });
    setMapping(resolved);
    setStep("options");
  };

  const dupStats = useMemo(() => {
    const keyToIndex = invertMapping(mapping);
    if (keyToIndex.phone == null && keyToIndex.instagram == null) return { dup: 0, total: rows.length };
    let dup = 0;
    rows.forEach(r => {
      const digits = keyToIndex.phone != null ? String(r[keyToIndex.phone] || "").replace(/\D/g, "") : "";
      if (digits && existingByPhone.has(digits)) { dup++; return; }
      const handle = keyToIndex.instagram != null
        ? String(r[keyToIndex.instagram] || "").trim().replace(/^@+/, "").toLowerCase()
        : "";
      if (!digits && handle && existingByInstagram.has(handle)) dup++;
    });
    return { dup, total: rows.length };
  }, [mapping, rows, existingByPhone, existingByInstagram]);

  const handleConfirmImport = async () => {
    setStep("importing");
    setProgress({ done: 0, total: rows.length });
    const keyToIndex = invertMapping(mapping);
    try {
      const res = await runImport({
        rows,
        keyToIndex,
        members,
        defaults: { type: defaultType, quality: defaultQuality },
        existingByPhone,
        existingByInstagram,
        clinicId: selectedClinicId,
        pipelineId,
        stageId,
        duplicateMode,
        taskTemplates: store.getTaskTemplates(pipelineId),
        onProgress: (done, total) => setProgress({ done, total }),
      });
      setResult(res);
      setStep("result");
      await store.refreshContacts();
    } catch (err) {
      console.error("Import failed:", err);
      toast({ title: "Erro na importação", description: err.message || "Tente novamente.", variant: "destructive" });
      setStep("options");
    }
  };

  const handleDownloadTemplate = () => {
    const { headers: h, rows: r } = buildTemplateRows(customFields);
    downloadBlob("modelo-importacao-leads.csv", toCsv(h, r));
  };

  const handleDownloadErrors = () => {
    if (!result?.errors?.length) return;
    downloadBlob("erros-importacao.csv", toCsv(["Linha", "Motivo", "Dados"], result.errors.map(e => [e.row ?? "", e.reason, e.raw || ""])));
  };

  const stages = pipelineId ? store.getStages(pipelineId) : [];

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) handleClose(); }}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Importar Leads de Planilha</DialogTitle>
        </DialogHeader>

        {step === "upload" && (
          <div className="space-y-4 py-4">
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFile(e.dataTransfer.files?.[0]); }}
              className={cn(
                "flex flex-col items-center justify-center gap-2 p-10 rounded-xl border-2 border-dashed cursor-pointer transition-colors text-center",
                dragOver ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-muted/30"
              )}
            >
              <Upload className="w-8 h-8 text-muted-foreground" />
              <p className="text-sm font-medium">Arraste sua planilha aqui ou clique para selecionar</p>
              <p className="text-xs text-muted-foreground">Aceita .csv, .xlsx ou .xls</p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                className="hidden"
                onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = ""; }}
              />
            </div>
            {parseError && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                {parseError}
              </div>
            )}
            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
              <FileSpreadsheet className="w-5 h-5 text-muted-foreground shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">Não tem uma planilha pronta?</p>
                <p className="text-xs text-muted-foreground">Baixe o modelo com as colunas recomendadas (inclui seus campos personalizados).</p>
              </div>
              <Button variant="outline" size="sm" onClick={handleDownloadTemplate}>
                <Download className="w-3.5 h-3.5 mr-1" />Baixar modelo
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Dica: mesmo sem usar o modelo, o sistema tenta identificar automaticamente as colunas de Nome, Telefone e demais campos pelo título — você confirma tudo na próxima etapa.
            </p>
          </div>
        )}

        {step === "mapping" && (
          <div className="space-y-4 py-4">
            <p className="text-sm text-muted-foreground">
              {rows.length} linha(s) encontrada(s). Confira para qual campo do CRM cada coluna vai. Colunas sem correspondência ficam como "Ignorar".
            </p>
            <div className="rounded-lg border border-border overflow-x-auto max-h-[360px] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted/80 backdrop-blur">
                  <tr className="border-b border-border">
                    <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Coluna na planilha</th>
                    <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Exemplo</th>
                    <th className="text-left px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Campo no CRM</th>
                  </tr>
                </thead>
                <tbody>
                  {headers.map((h, index) => (
                    <tr key={index} className="border-b border-border last:border-0">
                      <td className="px-3 py-2 font-medium align-top">{h || `Coluna ${index + 1}`}</td>
                      <td className="px-3 py-2 text-muted-foreground align-top">
                        {sampleValues(rows, index).map((v, i) => <div key={i} className="truncate max-w-[160px]">{v}</div>)}
                      </td>
                      <td className="px-3 py-2 align-top">
                        <select
                          value={mapping[index] ?? IGNORE_FIELD}
                          onChange={(e) => handleMapChange(index, e.target.value)}
                          className="w-full px-2 py-1.5 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none"
                        >
                          <option value={IGNORE_FIELD}>Ignorar coluna</option>
                          <optgroup label="Campos do lead">
                            {BUILTIN_FIELDS.map(f => (
                              <option key={f.key} value={f.key}>{f.label}{f.required ? " *" : ""}</option>
                            ))}
                          </optgroup>
                          {customFields.length > 0 && (
                            <optgroup label="Campos personalizados">
                              {customFields.map(cf => (
                                <option key={cf.id} value={`custom:${cf.name}`}>{cf.label}</option>
                              ))}
                            </optgroup>
                          )}
                          <option value={NEW_CUSTOM_FIELD}>+ Criar novo campo personalizado</option>
                        </select>
                        {mapping[index] === NEW_CUSTOM_FIELD && (
                          <input
                            type="text"
                            value={newFieldLabels[index] || ""}
                            onChange={(e) => setNewFieldLabels(prev => ({ ...prev, [index]: e.target.value }))}
                            placeholder="Nome do novo campo"
                            className="w-full mt-1.5 px-2 py-1.5 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none"
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!hasName && !hasInstagram && <p className="text-xs text-destructive">Selecione qual coluna é o Nome (ou mapeie o Instagram — o nome é gerado a partir do usuário).</p>}
            {!hasPhone && !hasInstagram && <p className="text-xs text-destructive">Selecione qual coluna é o Telefone ou o Instagram.</p>}
            {!hasName && hasInstagram && (
              <p className="text-xs text-muted-foreground">Sem coluna de Nome: o nome de cada contato será estimado a partir do usuário do Instagram.</p>
            )}
          </div>
        )}

        {step === "options" && (
          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Funil de destino</label>
                <select value={pipelineId} onChange={e => setPipelineId(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                  {pipelines.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Etapa inicial</label>
                <select value={stageId} onChange={e => setStageId(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                  {stages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tipo padrão (quando não houver na planilha)</label>
                <select value={defaultType} onChange={e => setDefaultType(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                  <option value="lead">Lead</option>
                  <option value="patient">Paciente</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Qualidade padrão</label>
                <select value={defaultQuality} onChange={e => setDefaultQuality(e.target.value)} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none">
                  <option value="bronze">Bronze</option>
                  <option value="silver">Prata</option>
                  <option value="gold">Ouro</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Contatos duplicados (mesmo telefone)</label>
              {dupStats.dup > 0 && (
                <p className="text-xs text-warning mt-1">{dupStats.dup} de {dupStats.total} linha(s) já existem na base (mesmo telefone ou Instagram).</p>
              )}
              <div className="mt-2 space-y-2">
                {[
                  { id: "skip", label: "Pular duplicados", desc: "Mantém os contatos já existentes sem alterar nada." },
                  { id: "update", label: "Atualizar contatos existentes", desc: "Preenche/atualiza os campos dos contatos já existentes com os dados da planilha." },
                  { id: "create", label: "Importar mesmo assim", desc: "Cria um novo contato mesmo se o telefone já existir." },
                ].map(opt => (
                  <label key={opt.id} className={cn("flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors", duplicateMode === opt.id ? "border-primary bg-primary/5" : "border-border hover:bg-muted/30")}>
                    <input type="radio" name="duplicateMode" className="mt-0.5" checked={duplicateMode === opt.id} onChange={() => setDuplicateMode(opt.id)} />
                    <div>
                      <p className="text-sm font-medium">{opt.label}</p>
                      <p className="text-xs text-muted-foreground">{opt.desc}</p>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === "importing" && (
          <div className="py-10 flex flex-col items-center justify-center gap-4">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Importando {progress.done} de {progress.total}...</p>
            <Progress value={progress.total ? (progress.done / progress.total) * 100 : 0} className="w-full max-w-sm" />
          </div>
        )}

        {step === "result" && result && (
          <div className="py-6 space-y-4">
            {(() => {
              const landed = result.created + result.updated;
              const nothingLanded = landed === 0 && result.errors.length > 0;
              const allSkipped = landed === 0 && result.errors.length === 0 && result.skipped > 0;
              const ok = !nothingLanded && !allSkipped;
              const Icon = ok ? CheckCircle2 : AlertTriangle;
              const title = nothingLanded
                ? "Nenhum contato importado"
                : allSkipped
                ? "Nenhum contato novo"
                : "Importação concluída";
              const boxClass = ok ? "bg-success/10" : "bg-destructive/10";
              const iconClass = ok ? "text-success" : "text-destructive";
              const titleClass = ok ? "text-success" : "text-destructive";
              const textClass = ok ? "text-success" : "text-destructive";
              return (
                <div className={cn("flex items-center gap-3 p-4 rounded-lg", boxClass)}>
                  <Icon className={cn("w-6 h-6 shrink-0", iconClass)} />
                  <div>
                    <p className={cn("text-sm font-semibold", titleClass)}>{title}</p>
                    <p className={cn("text-xs", textClass)}>
                      {result.created} criado(s) · {result.updated} atualizado(s) · {result.skipped} pulado(s) (duplicados)
                      {result.errors.length > 0 && ` · ${result.errors.length} com erro`}
                      {result.tasksCreated > 0 && ` · ${result.tasksCreated} tarefa(s) padrão criada(s)`}
                    </p>
                    {nothingLanded && (
                      <p className="text-xs text-destructive mt-1">Nenhuma linha foi gravada — confira os erros abaixo.</p>
                    )}
                    {allSkipped && (
                      <p className="text-xs text-warning mt-1">Todas as linhas já existiam na base (mesmo telefone ou Instagram).</p>
                    )}
                  </div>
                </div>
              );
            })()}
            {result.errors.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 text-warning" />Linhas com erro</p>
                  <Button variant="outline" size="sm" onClick={handleDownloadErrors}><Download className="w-3.5 h-3.5 mr-1" />Baixar relatório</Button>
                </div>
                <div className="rounded-lg border border-border max-h-40 overflow-y-auto divide-y divide-border">
                  {result.errors.slice(0, 50).map((e, i) => (
                    <div key={i} className="px-3 py-2 text-xs flex justify-between gap-2">
                      <span className="text-muted-foreground truncate">{e.raw}</span>
                      <span className="text-destructive shrink-0">{e.reason}{e.row ? ` (linha ${e.row})` : ""}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          {step === "upload" && (
            <Button variant="outline" onClick={handleClose}><X className="w-4 h-4 mr-1" />Cancelar</Button>
          )}
          {step === "mapping" && (
            <>
              <Button variant="outline" onClick={() => setStep("upload")}>Voltar</Button>
              <Button onClick={handleProceedFromMapping} disabled={!canProceedFromMapping}>Avançar</Button>
            </>
          )}
          {step === "options" && (
            <>
              <Button variant="outline" onClick={() => setStep("mapping")}>Voltar</Button>
              <Button onClick={handleConfirmImport} disabled={!pipelineId || !stageId}>Importar {rows.length} contato(s)</Button>
            </>
          )}
          {step === "result" && (
            <Button onClick={handleClose}>Concluir</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
