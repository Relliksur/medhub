import React, { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Send, AlertTriangle, CheckCircle2, Plus, X, RefreshCw, Copy, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import {
  VARIABLES, TEMPLATE_STATUS, REJECTION_HINT, autoCall, extractVars, renderSample, validateWaTemplate, channelName,
} from "@/lib/automations";

const sel = "w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border bg-card focus:ring-2 focus:ring-ring outline-none disabled:opacity-60";
const lbl = "text-xs font-semibold text-muted-foreground uppercase tracking-wider";
const SUBMITTED = ["pending", "approved", "paused", "disabled", "archived"];

const blank = (kind) => ({
  kind, name: "", description: "", body: "", header_text: "", footer: "", buttons: [], samples: {},
  category: "utility", language: "pt_BR", channel_id: "",
});

export default function TemplateEditor({ open, onClose, clinicId, template, initial, waChannels, onSaved }) {
  const [form, setForm] = useState(blank("text"));
  const [saving, setSaving] = useState("");
  const bodyRef = useRef(null);
  const locked = !!template && form.kind === "whatsapp" && SUBMITTED.includes(template.status);

  useEffect(() => {
    if (!open) return;
    if (template) setForm({ ...blank(template.kind), ...template, buttons: template.buttons || [], samples: template.samples || {} });
    else setForm({ ...blank(initial?.kind || "text"), ...(initial || {}), buttons: initial?.buttons || [] });
  }, [open, template, initial]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const isWa = form.kind === "whatsapp";
  const vars = useMemo(() => extractVars(form.body, isWa ? form.header_text : ""), [form.body, form.header_text, isWa]);
  const check = useMemo(() => (isWa ? validateWaTemplate(form) : {
    errors: [
      ...(form.name.trim() ? [] : ["Dê um nome à mensagem."]), ...(form.body.trim() ? [] : ["Escreva o texto da mensagem."]),
      ...(form.body.length > 1000 ? ["O texto passa de 1000 caracteres (limite do Instagram)."] : []),
      ...extractVars(form.body).filter((v) => !VARIABLES[v]).map((v) => `Variável desconhecida: {{${v}}}.`),
    ], warnings: [],
  }), [form, isWa]);

  const insertVar = (key) => {
    const el = bodyRef.current;
    const token = `{{${key}}}`;
    if (!el) { set({ body: form.body + token }); return; }
    const s = el.selectionStart ?? form.body.length; const e = el.selectionEnd ?? s;
    set({ body: form.body.slice(0, s) + token + form.body.slice(e) });
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + token.length, s + token.length); });
  };

  const payload = () => ({ ...form, id: template?.id });
  const save = async (submit = false) => {
    setSaving(submit ? "submit" : "save");
    try {
      const r = await autoCall("tpl_save", clinicId, payload());
      if (!r?.ok) { toast({ title: "Não foi possível salvar", description: r?.message, variant: "destructive" }); return; }
      let row = r.template;
      if (submit) {
        const s = await autoCall("tpl_submit", clinicId, { id: row.id, channel_id: form.channel_id || undefined });
        if (!s?.ok) { toast({ title: "A Meta não recebeu o modelo", description: s?.message, variant: "destructive" }); onSaved?.(row); return; }
        row = s.template;
        toast({ title: "Enviado para a Meta", description: "A análise leva até 24 horas. O status aparece aqui assim que a Meta responder." });
      } else toast({ title: "Mensagem salva" });
      onSaved?.(row);
      onClose();
    } finally { setSaving(""); }
  };

  const refresh = async () => {
    setSaving("sync");
    const r = await autoCall("tpl_sync", clinicId);
    setSaving("");
    if (r?.ok) { toast({ title: r.updated ? "Status atualizado" : "Sem novidades da Meta" }); onSaved?.(); onClose(); }
    else toast({ title: "Não foi possível consultar a Meta", description: r?.message, variant: "destructive" });
  };

  const duplicate = async () => {
    setSaving("dup");
    const r = await autoCall("tpl_save", clinicId, { ...form, id: undefined, name: `${form.name} (cópia)` });
    setSaving("");
    if (r?.ok) { toast({ title: "Cópia criada como rascunho" }); onSaved?.(r.template); onClose(); }
    else toast({ title: "Não foi possível duplicar", description: r?.message, variant: "destructive" });
  };

  const addButton = (type) => set({ buttons: [...form.buttons, type === "quick_reply" ? { type, text: "" } : type === "url" ? { type, text: "", url: "https://" } : { type, text: "", phone: "" }] });
  const setButton = (i, patch) => set({ buttons: form.buttons.map((b, j) => (j === i ? { ...b, ...patch } : b)) });
  const status = template ? TEMPLATE_STATUS[template.status] : null;
  const preview = renderSample(form.body, form.samples);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {template ? "Editar mensagem" : "Nova mensagem"}
            {status && <span className={cn("text-[11px] font-medium px-2 py-0.5 rounded-full", status.cls)}>{status.label}</span>}
          </DialogTitle>
        </DialogHeader>

        <div className="grid md:grid-cols-[1fr_300px] gap-6">
          <div className="space-y-4">
            {!template && (
              <div className="grid grid-cols-2 gap-2">
                {[["text", "Texto livre", "Vai na hora, dentro da janela de resposta (24 h). Funciona no WhatsApp, Messenger e Instagram."],
                  ["whatsapp", "Modelo oficial do WhatsApp", "Precisa ser aprovado pela Meta (até 24 h). É o único tipo que pode ser enviado depois das 24 h ou para quem nunca escreveu."]].map(([k, t, d]) => (
                  <button key={k} onClick={() => set({ kind: k })} className={cn("text-left p-3 rounded-lg border transition-colors", form.kind === k ? "border-primary bg-primary/5" : "border-border hover:bg-muted")}>
                    <p className="text-sm font-semibold">{t}</p><p className="text-[11px] text-muted-foreground mt-0.5">{d}</p>
                  </button>
                ))}
              </div>
            )}

            {locked && (
              <div className="flex gap-2 p-3 rounded-lg bg-warning/10 border border-warning/25 text-xs text-warning">
                <Info className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Este modelo já foi enviado à Meta, que analisou exatamente este texto. Por isso só o nome interno e a descrição podem mudar. Para alterar o texto, use <b>Duplicar</b> e envie a cópia para aprovação.</span>
              </div>
            )}
            {template?.status === "rejected" && (
              <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/25 text-xs text-destructive space-y-1">
                <p className="font-semibold">A Meta reprovou este modelo.</p>
                {template.rejection_reason && <p>{REJECTION_HINT[template.rejection_reason] || template.rejection_reason}</p>}
                <p>Ajuste o texto e envie de novo.</p>
              </div>
            )}
            {["paused", "disabled"].includes(template?.status) && (
              <div className="p-3 rounded-lg bg-warning/10 border border-warning/25 text-xs text-warning">
                A Meta {template.status === "paused" ? "pausou" : "desativou"} este modelo por feedback negativo dos clientes ou baixa leitura. Enquanto estiver assim, ele não é enviado. {template.rejection_reason}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className={lbl}>Nome (só para vocês) *</label>
                <Input value={form.name} onChange={(e) => set({ name: e.target.value })} className="mt-1" placeholder="Ex.: Lembrete de consulta" />
              </div>
              <div>
                <label className={lbl}>Descrição</label>
                <Input value={form.description} onChange={(e) => set({ description: e.target.value })} className="mt-1" placeholder="Quando usar" />
              </div>
            </div>

            {isWa && (
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className={lbl}>Categoria na Meta</label>
                  <select disabled={locked} value={form.category} onChange={(e) => set({ category: e.target.value })} className={sel}>
                    <option value="utility">Utilidade (lembretes, confirmações)</option>
                    <option value="marketing">Marketing (ofertas, reativação)</option>
                  </select>
                </div>
                <div>
                  <label className={lbl}>Idioma</label>
                  <select disabled={locked} value={form.language} onChange={(e) => set({ language: e.target.value })} className={sel}>
                    <option value="pt_BR">Português (Brasil)</option><option value="en_US">English (US)</option><option value="es">Español</option>
                  </select>
                </div>
                <div>
                  <label className={lbl}>Enviar à Meta por</label>
                  <select disabled={locked || !waChannels.length} value={form.channel_id} onChange={(e) => set({ channel_id: e.target.value })} className={sel}>
                    {waChannels.length === 0 && <option value="">Nenhum WhatsApp conectado</option>}
                    {waChannels.length > 0 && <option value="">Primeiro número conectado</option>}
                    {waChannels.map((c) => <option key={c.id} value={c.id}>{channelName(c)}</option>)}
                  </select>
                </div>
              </div>
            )}

            {isWa && (
              <div>
                <label className={lbl}>Cabeçalho (opcional)</label>
                <Input disabled={locked} value={form.header_text} onChange={(e) => set({ header_text: e.target.value })} className="mt-1" placeholder="Ex.: Sua consulta" maxLength={60} />
              </div>
            )}

            <div>
              <div className="flex items-center justify-between">
                <label className={lbl}>Texto *</label>
                <span className="text-[10px] text-muted-foreground">{form.body.length}/{isWa ? 1024 : 1000}</span>
              </div>
              <Textarea ref={bodyRef} disabled={locked} value={form.body} onChange={(e) => set({ body: e.target.value })} rows={6} className="mt-1" placeholder="Olá {{primeiro_nome}}, …" />
              {!locked && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {Object.entries(VARIABLES).map(([k, v]) => (
                    <button key={k} type="button" title={v.label} onClick={() => insertVar(k)} className="text-[11px] px-2 py-0.5 rounded-full border border-border bg-muted/40 hover:bg-primary/10 hover:border-primary/40 transition-colors">
                      {`{{${k}}}`}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {isWa && (
              <>
                <div>
                  <label className={lbl}>Rodapé (opcional)</label>
                  <Input disabled={locked} value={form.footer} onChange={(e) => set({ footer: e.target.value })} className="mt-1" placeholder="Ex.: Equipe da clínica" maxLength={60} />
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <label className={lbl}>Botões (opcional)</label>
                    {!locked && (
                      <div className="flex gap-1">
                        <Button type="button" size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => addButton("quick_reply")}><Plus className="w-3 h-3 mr-0.5" />Resposta rápida</Button>
                        <Button type="button" size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => addButton("url")}><Plus className="w-3 h-3 mr-0.5" />Link</Button>
                        <Button type="button" size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => addButton("phone")}><Plus className="w-3 h-3 mr-0.5" />Ligar</Button>
                      </div>
                    )}
                  </div>
                  <div className="space-y-2 mt-2">
                    {form.buttons.map((b, i) => (
                      <div key={i} className="flex gap-2 items-center">
                        <span className="text-[10px] font-semibold uppercase text-muted-foreground w-16 shrink-0">{{ quick_reply: "Resposta", url: "Link", phone: "Ligar" }[b.type]}</span>
                        <Input disabled={locked} value={b.text} onChange={(e) => setButton(i, { text: e.target.value })} placeholder="Texto do botão" maxLength={25} className="h-8 text-sm" />
                        {b.type === "url" && <Input disabled={locked} value={b.url} onChange={(e) => setButton(i, { url: e.target.value })} placeholder="https://…" className="h-8 text-sm" />}
                        {b.type === "phone" && <Input disabled={locked} value={b.phone} onChange={(e) => setButton(i, { phone: e.target.value })} placeholder="(11) 4004-1234" className="h-8 text-sm" />}
                        {!locked && <button onClick={() => set({ buttons: form.buttons.filter((_, j) => j !== i) })} className="p-1 text-muted-foreground hover:text-destructive"><X className="w-4 h-4" /></button>}
                      </div>
                    ))}
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-1">Se o cliente tocar em um botão “Parar de receber” (ou escrever “parar”, “sair”), o sistema deixa de enviar mensagens automáticas a ele.</p>
                </div>
                {vars.length > 0 && (
                  <div>
                    <label className={lbl}>Exemplos das variáveis (a Meta exige para analisar)</label>
                    <div className="grid sm:grid-cols-2 gap-2 mt-1">
                      {vars.filter((v) => VARIABLES[v]).map((v) => (
                        <div key={v} className="flex items-center gap-2">
                          <span className="text-[11px] text-muted-foreground w-28 shrink-0 truncate">{`{{${v}}}`}</span>
                          <Input disabled={locked} value={form.samples[v] ?? VARIABLES[v].sample} onChange={(e) => set({ samples: { ...form.samples, [v]: e.target.value } })} className="h-8 text-sm" />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="space-y-4">
            <div>
              <p className={cn(lbl, "mb-2")}>Pré-visualização</p>
              <div className="rounded-xl bg-muted p-3">
                <div className="bg-card rounded-lg rounded-tl-none shadow-sm p-2.5 text-[13px] leading-snug whitespace-pre-wrap break-words">
                  {isWa && form.header_text && <p className="font-semibold mb-1">{renderSample(form.header_text, form.samples)}</p>}
                  {preview || <span className="text-muted-foreground">Seu texto aparece aqui…</span>}
                  {isWa && form.footer && <p className="text-[11px] text-muted-foreground mt-1.5">{form.footer}</p>}
                </div>
                {isWa && form.buttons.map((b, i) => (
                  <div key={i} className="mt-1 bg-card rounded-lg shadow-sm text-center text-[13px] text-info font-medium py-1.5">{b.text || "Botão"}</div>
                ))}
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">Os valores são exemplos; cada cliente recebe os próprios dados.</p>
            </div>

            <div className="space-y-1.5">
              {check.errors.map((e, i) => <p key={i} className="flex gap-1.5 text-xs text-destructive"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />{e}</p>)}
              {check.warnings.map((e, i) => <p key={i} className="flex gap-1.5 text-xs text-warning"><Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />{e}</p>)}
              {!check.errors.length && <p className="flex gap-1.5 text-xs text-success"><CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />{isWa ? "Dentro das regras da Meta." : "Pronta para usar."}</p>}
            </div>

            {template?.submitted_at && (
              <p className="text-[11px] text-muted-foreground">Enviado à Meta em {new Date(template.submitted_at).toLocaleString("pt-BR")}{template.wa_name ? ` · nome na Meta: ${template.wa_name}` : ""}{template.quality ? ` · qualidade: ${template.quality}` : ""}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
          <div className="flex gap-2">
            {template && isWa && template.status !== "draft" && (
              <Button variant="outline" size="sm" onClick={refresh} disabled={!!saving}>{saving === "sync" ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 mr-1" />}Atualizar status</Button>
            )}
            {template && isWa && (
              <Button variant="outline" size="sm" onClick={duplicate} disabled={!!saving}><Copy className="w-3.5 h-3.5 mr-1" />Duplicar</Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>Fechar</Button>
            <Button variant={isWa && !locked ? "outline" : "default"} onClick={() => save(false)} disabled={!!saving || (!locked && check.errors.length > 0 && !isWa)}>
              {saving === "save" && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}Salvar{isWa && !locked ? " rascunho" : ""}
            </Button>
            {isWa && !locked && (
              <Button onClick={() => save(true)} disabled={!!saving || check.errors.length > 0 || !waChannels.length} title={!waChannels.length ? "Conecte um WhatsApp em Integrações" : ""}>
                {saving === "submit" ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Send className="w-4 h-4 mr-1" />}Enviar para aprovação
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
