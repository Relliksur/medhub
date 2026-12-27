import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Loader2, PhoneCall } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { errMsg, voipCall } from '@/lib/prospect-actions';

const sel = 'native-select';
const PROVIDERS = [
  { id: 'none', nome: 'Só o telefone do computador/celular', desc: 'O botão “Ligar” abre o discador do aparelho (softphone, 3CX, Zoiper…). Sem custo e sem configurar nada; o resultado da ligação é registrado por você.' },
  { id: 'twilio', nome: 'Twilio (ligar pelo sistema)', desc: 'O sistema liga para o seu telefone e, ao atender, completa a chamada para o lead. Registra resultado, duração e (opcional) gravação sozinho.' },
  { id: 'generic', nome: 'Outra central / VOIP (webhook)', desc: 'Qualquer central que consiga enviar um aviso (webhook) ao fim de cada ligação: Zenvia, Vono, 3CX, Asterisk, Zapier, Make…' },
];

export default function VoipPanel({ clinicId }) {
  const [st, setSt] = useState(null);
  const [f, setF] = useState({ provider: 'none', name: '', account_sid: '', auth_token: '', from_number: '', agent_phone: '', record_calls: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [secret, setSecret] = useState('');

  const apply = useCallback((r) => {
    setSt(r);
    const a = r.account;
    if (a) setF((o) => ({ ...o, provider: a.provider, name: a.name || '', account_sid: a.account_sid || '', from_number: a.from_number || '', agent_phone: a.agent_phone || '', record_calls: !!a.record_calls, auth_token: '' }));
  }, []);
  useEffect(() => { voipCall('voip_status', clinicId).then(apply).catch((e) => setErr(errMsg(e))); }, [clinicId, apply]);

  const run = async (fn) => { setBusy(true); setErr(''); setMsg(''); try { await fn(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); } };
  const save = () => run(async () => { const r = await voipCall('voip_save', clinicId, f); apply(r); if (r.webhook_secret) setSecret(r.webhook_secret); setMsg('Salvo.'); });
  const test = () => run(async () => { const r = await voipCall('voip_test', clinicId); apply(r); setMsg(r.message || (r.ok ? 'Conectado.' : '')); });
  const off = () => { if (!window.confirm('Desconectar a telefonia? Os registros de ligação continuam.')) return; run(async () => { await voipCall('voip_disconnect', clinicId); setSt({ account: null }); setSecret(''); setF({ provider: 'none', name: '', account_sid: '', auth_token: '', from_number: '', agent_phone: '', record_calls: false }); setMsg('Telefonia desconectada.'); }); };
  const copy = (t) => navigator.clipboard?.writeText(t).then(() => setMsg('Copiado.')).catch(() => {});

  if (!st && !err) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground/70" />;
  const acc = st?.account;
  const set = (k, v) => setF((o) => ({ ...o, [k]: v }));
  const prov = PROVIDERS.find((p) => p.id === f.provider);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-2 md:grid-cols-3">
        {PROVIDERS.map((p) => (
          <button key={p.id} type="button" onClick={() => set('provider', p.id)} className={`rounded-xl border p-3 text-left ${f.provider === p.id ? 'border-border bg-muted/60' : 'border-border bg-card hover:bg-muted/60'}`}>
            <div className="flex items-center gap-1 text-sm font-semibold text-foreground"><PhoneCall className="h-4 w-4" />{p.nome}</div>
            <p className="mt-1 text-xs text-muted-foreground">{p.desc}</p>
          </button>
        ))}
      </div>

      {f.provider === 'twilio' && (
        <div className="grid gap-3 rounded-xl border border-border bg-card p-3 md:grid-cols-2">
          <label className="text-xs text-muted-foreground">Account SID (começa com AC)<Input value={f.account_sid} onChange={(e) => set('account_sid', e.target.value)} placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" /></label>
          <label className="text-xs text-muted-foreground">Auth Token {st?.has_token && <span className="text-success">(já salvo; deixe vazio para manter)</span>}<Input type="password" autoComplete="off" value={f.auth_token} onChange={(e) => set('auth_token', e.target.value)} /></label>
          <label className="text-xs text-muted-foreground">Número do Twilio (aparece para o lead)<Input value={f.from_number} onChange={(e) => set('from_number', e.target.value)} placeholder="+55 11 4004-1234" /></label>
          <label className="text-xs text-muted-foreground">Seu telefone (toca primeiro)<Input value={f.agent_phone} onChange={(e) => set('agent_phone', e.target.value)} placeholder="(11) 99999-0000" /></label>
          <label className="flex items-center gap-2 text-sm text-foreground/80 md:col-span-2"><Switch checked={f.record_calls} onCheckedChange={(v) => set('record_calls', v)} />Gravar as ligações</label>
          {f.record_calls && <p className="text-xs text-warning md:col-span-2">Gravar exige avisar o médico no início da ligação (LGPD). A gravação fica no Twilio e o link aparece no histórico.</p>}
          <p className="text-xs text-muted-foreground md:col-span-2">Criar conta e comprar número no Twilio tem custo próprio (cobrado por eles, por minuto). O sistema não cria nada por você: informe os dados da sua conta.</p>
        </div>
      )}

      {f.provider === 'generic' && (
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3 text-sm">
          <label className="text-xs text-muted-foreground">Nome da central<Input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Ex.: 3CX do consultório" /></label>
          {acc?.webhook_url ? (
            <>
              <p className="text-xs text-foreground/80">Configure a sua central para enviar um <b>POST</b> em JSON a este endereço quando uma ligação terminar:</p>
              <div className="flex items-center gap-2"><code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-xs">{acc.webhook_url}</code><Button size="sm" variant="outline" onClick={() => copy(acc.webhook_url)}><Copy className="h-3 w-3" /></Button></div>
              <pre className="overflow-x-auto rounded bg-primary p-2 text-[11px] text-muted-foreground/70">{`{ "event": "call.ended", "id": "id-da-chamada", "direction": "outbound",\n  "to": "+5511999990000", "from": "+551140041234",\n  "status": "answered | no-answer | busy | failed",\n  "duration": 184, "recording_url": "https://..." }`}</pre>
              <p className="text-xs text-foreground/80">Assine o corpo com HMAC-SHA256 usando o segredo e envie no cabeçalho <code>X-RubroCRM-Signature: sha256=&lt;assinatura&gt;</code>. Sem assinatura válida a chamada é recusada.</p>
              {secret ? <div className="rounded-md bg-warning/10 p-2 text-xs text-warning">Segredo (aparece só agora, copie): <code className="break-all">{secret}</code> <Button size="sm" variant="outline" className="ml-1" onClick={() => copy(secret)}>Copiar</Button></div>
                : <Button size="sm" variant="outline" className="self-start" disabled={busy} onClick={() => run(async () => { const r = await voipCall('voip_save', clinicId, { ...f, rotate_secret: true }); apply(r); setSecret(r.webhook_secret || ''); })}>Gerar novo segredo</Button>}
            </>
          ) : <p className="text-xs text-muted-foreground">Salve para gerar o endereço do webhook e o segredo.</p>}
        </div>
      )}

      {err && <p className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{err}</p>}
      {msg && <p className="rounded-md bg-success/10 p-2 text-sm text-success">{msg}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy} onClick={save}>Salvar telefonia</Button>
        {acc && acc.provider !== 'none' && <Button variant="outline" disabled={busy} onClick={test}>Testar conexão</Button>}
        {acc && <Button variant="ghost" className="text-destructive" disabled={busy} onClick={off}>Desconectar</Button>}
        {acc && acc.provider !== 'none' && <span className={`text-xs ${acc.status === 'connected' ? 'text-success' : acc.status === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>Situação: {acc.status === 'connected' ? 'conectado' : acc.status === 'error' ? `erro: ${acc.last_error}` : 'aguardando teste'}{acc.last_event_at ? ` · última ligação ${new Date(acc.last_event_at).toLocaleString('pt-BR')}` : ''}</span>}
      </div>
      <p className="text-xs text-muted-foreground/70">{prov?.id === 'none' ? 'Dica: no “Só telefone”, registre o resultado pelo botão ✓/✕ na aba Ligações.' : ''}</p>
    </div>
  );
}
