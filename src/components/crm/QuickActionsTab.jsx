import React, { useState } from "react";
import { Play, MessageSquare, Mail, Copy, Send, Check, Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useCrmStore } from "@/lib/crmStore";
import QuickActionEditModal from "@/components/crm/QuickActionEditModal";

function fillTemplate(body, lead) {
  const firstName = lead?.name?.split(" ")[0] || "";
  return body
    .replace(/{nome_completo}/g, lead?.name || "")
    .replace(/{nome}/g, firstName)
    .replace(/{telefone}/g, lead?.phone || "")
    .replace(/{email}/g, lead?.email || "");
}

export default function QuickActionsTab({ lead }) {
  const store = useCrmStore();
  const quickActions = store.getQuickActions();
  const [preview, setPreview] = useState(null);
  const [copied, setCopied] = useState(false);
  const [editAction, setEditAction] = useState(null);
  const [isNew, setIsNew] = useState(false);

  const handlePlay = (template) => {
    setPreview({ ...template, message: fillTemplate(template.body, lead) });
    setCopied(false);
  };

  const handleSendWhatsApp = () => {
    const phone = (lead?.phone || "").replace(/\D/g, "");
    window.open(`https://wa.me/55${phone}?text=${encodeURIComponent(preview.message)}`, "_blank");
    setPreview(null);
  };

  const handleSendEmail = () => {
    const to = encodeURIComponent(lead?.email || "");
    const subject = encodeURIComponent(preview?.name || "");
    const body = encodeURIComponent(preview?.message || "");
    window.location.href = `mailto:${to}?subject=${subject}&body=${body}`;
    setPreview(null);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(preview.message);
    setCopied(true);
  };

  const handleSave = (data) => {
    if (isNew) {
      store.addQuickAction(data);
    } else if (editAction) {
      store.updateQuickAction(editAction.id, data);
    }
  };

  const handleCloseEdit = () => {
    setEditAction(null);
    setIsNew(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm text-muted-foreground">Fluxos de mensagens prontos. Clique em play para visualizar e enviar.</p>
        <Button size="sm" variant="outline" onClick={() => { setIsNew(true); setEditAction(null); }}>
          <Plus className="w-3.5 h-3.5 mr-1" />Nova Mensagem
        </Button>
      </div>

      {quickActions.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          <MessageSquare className="w-10 h-10 mx-auto mb-2 opacity-30" />
          <p className="text-sm">Nenhuma mensagem rápida. Clique em "Nova Mensagem" para criar.</p>
        </div>
      ) : (
        quickActions.map(t => (
          <div key={t.id} className="flex items-center gap-3 p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors group">
            <div className={cn("p-2 rounded-lg shrink-0", t.channel === "whatsapp" ? "bg-success/10" : "bg-info/10")}>
              {t.channel === "whatsapp" ? <MessageSquare className="w-3.5 h-3.5 text-success" /> : <Mail className="w-3.5 h-3.5 text-info" />}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium">{t.name}</p>
              <p className="text-xs text-muted-foreground truncate">{t.description}</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <button onClick={() => { setIsNew(false); setEditAction(t); }} className="p-1.5 rounded-lg hover:bg-background text-muted-foreground hover:text-foreground transition-colors">
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => store.deleteQuickAction(t.id)} className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <Button size="sm" variant="outline" onClick={() => handlePlay(t)}>
                <Play className="w-3.5 h-3.5 mr-1" />Play
              </Button>
            </div>
          </div>
        ))
      )}

      <Dialog open={!!preview} onOpenChange={() => setPreview(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{preview?.name}</DialogTitle></DialogHeader>
          <div className="py-2">
            <div className="p-3 rounded-lg bg-muted text-sm whitespace-pre-wrap">{preview?.message}</div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={handleCopy}>
              {copied ? <Check className="w-4 h-4 mr-1" /> : <Copy className="w-4 h-4 mr-1" />}
              {copied ? "Copiado!" : "Copiar"}
            </Button>
            {preview?.channel === "whatsapp" ? (
              <Button onClick={handleSendWhatsApp} disabled={!(lead?.phone || "").replace(/\D/g, "")}><Send className="w-4 h-4 mr-1" /> Enviar no WhatsApp</Button>
            ) : (
              <Button onClick={handleSendEmail} disabled={!lead?.email}><Mail className="w-4 h-4 mr-1" /> Enviar por E-mail</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <QuickActionEditModal
        open={!!editAction || isNew}
        onClose={handleCloseEdit}
        action={editAction}
        onSave={handleSave}
      />
    </div>
  );
}