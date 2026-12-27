import React, { useState } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { errMsg, voipCall } from '@/lib/prospect-actions';

const EVENTS = [
  ['call.ended', 'Ligação terminou (atendeu ou não)'],
  ['touch.created', 'Toque registrado no lead'],
  ['lead.phase_changed', 'Lead mudou de fase'],
  ['lead.replied', 'Lead respondeu no WhatsApp'],
  ['meeting.scheduled', 'Reunião agendada'],
];

export default function ApiPanel({ clinicId, cfg, save, reload }) {
  const hooks = cfg.integrations.webhooks || [];
  const [f, setF] = useState({ name: '', url: '', events: ['call.ended'] });
  const [adding, setAdding] = useState(false);
  const [secret, setSecret] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn) => { setBusy(true); setErr(''); setMsg(''); try { await fn(); await reload(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); } };
  const copy = (t) => navigator.clipboard?.writeText(t).then(() => setMsg('Copiado.')).catch(() => {});
  const toggleEv = (e) => setF((o) => ({ ...o, events: o.events.includes(e) ? o.events.filter((x) => x !== e) : [...o.events, e] }));

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-xl border border-border bg-card p-3">
        <h4 className="text-sm font-semibold text-foreground">Registros automáticos</h4>
        <label className="mt-2 flex items-start gap-3 text-sm text-foreground/80">
          <Switch checked={cfg.integrations.log_whatsapp_replies !== false} onCheckedChange={(v) => run(() => save({ integrations: { ...cfg.integrations, log_whatsapp_replies: v } }))} />
          <span><b>Resposta de WhatsApp vira toque.</b> Quando um lead do Funil responde pelo WhatsApp conectado (Integrações), o sistema registra “Ele respondeu” e põe o lead em “Responder agora”.</span>
        </label>
        <p className="mt-2 text-xs text-muted-foreground">Ligações feitas pelo VOIP (passo anterior) também entram sozinhas no histórico e na fila. Mensagens automáticas por etapa e lembretes ficam em <Link to="/automations" className="underline">Automações</Link>; os canais do WhatsApp, Instagram e Messenger em <Link to="/integrations" className="underline">Integrações</Link>.</p>
      </section>

      <section className="rounded-xl border border-border bg-card p-3">
        <div className="flex items-center justify-between">
          <div><h4 className="text-sm font-semibold text-foreground">Webhooks de saída (outras APIs)</h4><p className="text-xs text-muted-foreground">Avisa outro sistema (Zapier, Make, n8n, planilha, seu CRM) quando algo acontece. Cada aviso vai assinado.</p></div>
          <Button size="sm" variant="outline" onClick={() => { setAdding(true); setSecret(null); }}><Plus className="mr-1 h-4 w-4" />Novo</Button>
        </div>
        {err && <p className="mt-2 rounded-md bg-destructive/10 p-2 text-sm text-destructive">{err}</p>}
        {msg && <p className="mt-2 rounded-md bg-success/10 p-2 text-sm text-success">{msg}</p>}
        {secret && <div className="mt-2 rounded-md bg-warning/10 p-2 text-xs text-warning">Segredo do webhook “{secret.name}” (aparece só agora): <code className="break-all">{secret.value}</code> <Button size="sm" variant="outline" className="ml-1" onClick={() => copy(secret.value)}><Copy className="h-3 w-3" /></Button><br />Quem recebe confere a assinatura: cabeçalho <code>X-RubroCRM-Signature: sha256=HMAC-SHA256(corpo, segredo)</code>.</div>}
        <ul className="mt-2 divide-y divide-border">
          {hooks.length === 0 && <li className="py-2 text-sm text-muted-foreground/70">Nenhum webhook.</li>}
          {hooks.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <div className="min-w-0 flex-1"><div className="font-medium text-foreground">{h.name}</div><div className="truncate text-xs text-muted-foreground">{h.url}</div><div className="text-[11px] text-muted-foreground/70">{(h.events || []).join(' · ')}</div></div>
              <Switch checked={h.enabled !== false} disabled={busy} onCheckedChange={(v) => run(() => voipCall('hook_save', clinicId, { ...h, enabled: v }))} aria-label="Ativo" />
              <Button size="sm" variant="outline" disabled={busy} onClick={() => run(async () => { const r = await voipCall('hook_test', clinicId, { id: h.id }); setMsg(r.ok ? `Teste enviado (resposta ${r.status}).` : `Falhou: ${r.message || `resposta ${r.status}`}`); })}>Testar</Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(async () => { const r = await voipCall('hook_save', clinicId, { ...h, rotate_secret: true }); setSecret({ name: h.name, value: r.secret }); })}>Novo segredo</Button>
              <button type="button" aria-label="Excluir" className="text-muted-foreground/70 hover:text-destructive" onClick={() => window.confirm(`Excluir o webhook “${h.name}”?`) && run(() => voipCall('hook_delete', clinicId, { id: h.id }))}><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
        {adding && (
          <div className="mt-3 grid gap-2 rounded-lg border border-border p-3 md:grid-cols-2">
            <label className="text-xs text-muted-foreground">Nome<Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="CRM externo" /></label>
            <label className="text-xs text-muted-foreground">Endereço (https)<Input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://hooks.exemplo.com/abc" /></label>
            <div className="md:col-span-2"><p className="text-xs text-muted-foreground">Avisar quando:</p><div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">{EVENTS.map(([k, n]) => <label key={k} className="flex items-center gap-1 text-sm text-foreground/80"><input type="checkbox" checked={f.events.includes(k)} onChange={() => toggleEv(k)} />{n}</label>)}</div></div>
            <div className="flex gap-2 md:col-span-2"><Button size="sm" disabled={busy} onClick={() => run(async () => { const r = await voipCall('hook_save', clinicId, f); setSecret({ name: r.hook.name, value: r.secret }); setAdding(false); setF({ name: '', url: '', events: ['call.ended'] }); })}>Salvar</Button><Button size="sm" variant="outline" onClick={() => setAdding(false)}>Cancelar</Button></div>
          </div>
        )}
        <p className="mt-2 text-xs text-muted-foreground/70">Só endereços https públicos. Endereços internos (localhost, IP) são recusados.</p>
      </section>
    </div>
  );
}
