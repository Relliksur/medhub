import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { MessageSquare, Mail } from "lucide-react";
import { cn } from "@/lib/utils";

const variables = ["{nome}", "{nome_completo}", "{telefone}", "{email}"];

export default function QuickActionEditModal({ open, onClose, action, onSave }) {
  const [form, setForm] = useState({ name: "", channel: "whatsapp", description: "", body: "" });

  useEffect(() => {
    if (action) {
      setForm({
        name: action.name || "",
        channel: action.channel || "whatsapp",
        description: action.description || "",
        body: action.body || "",
      });
    } else {
      setForm({ name: "", channel: "whatsapp", description: "", body: "" });
    }
  }, [action, open]);

  const handleSave = () => {
    if (!form.name.trim() || !form.body.trim()) return;
    onSave(form);
    onClose();
  };

  const insertVariable = (varName) => {
    setForm(f => ({ ...f, body: f.body + varName }));
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{action ? "Editar Mensagem Rápida" : "Nova Mensagem Rápida"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome *</label>
            <input type="text" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Ex: Boas-vindas, Confirmação..." />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Canal</label>
            <div className="flex gap-2 mt-1">
              <button
                onClick={() => setForm({ ...form, channel: "whatsapp" })}
                className={cn("flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-colors", form.channel === "whatsapp" ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-border text-muted-foreground hover:bg-muted")}
              >
                <MessageSquare className="w-3.5 h-3.5" /> WhatsApp
              </button>
              <button
                onClick={() => setForm({ ...form, channel: "email" })}
                className={cn("flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-colors", form.channel === "email" ? "border-blue-500 bg-blue-50 text-blue-700" : "border-border text-muted-foreground hover:bg-muted")}
              >
                <Mail className="w-3.5 h-3.5" /> E-mail
              </button>
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Descrição</label>
            <input type="text" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none" placeholder="Breve descrição da mensagem" />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Mensagem *</label>
            <textarea value={form.body} onChange={e => setForm({ ...form, body: e.target.value })} rows={5} className="w-full mt-1 px-3 py-2 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none resize-none" placeholder="Digite a mensagem..." />
            <div className="flex flex-wrap gap-1.5 mt-2">
              <span className="text-xs text-muted-foreground self-center mr-1">Inserir variável:</span>
              {variables.map(v => (
                <button key={v} onClick={() => insertVariable(v)} className="text-xs px-2 py-1 rounded-full bg-muted hover:bg-primary/10 text-muted-foreground hover:text-primary transition-colors font-mono">
                  {v}
                </button>
              ))}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSave} disabled={!form.name.trim() || !form.body.trim()}>Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}