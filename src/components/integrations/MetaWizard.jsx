import React, { useCallback, useEffect, useState } from "react";
import {
  Copy, Check, ExternalLink, Loader2, AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Info, Search, Link2,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { CHANNELS, metaCall, registrationStage } from "@/lib/meta";

const STEPS = ["Preparação", "Criar o app", "Chaves do app", "Usuário do sistema", "Webhook", "Contas", "Testar"];

const SCOPE_LABELS = {
  whatsapp_business_management: "whatsapp_business_management",
  whatsapp_business_messaging: "whatsapp_business_messaging",
  pages_messaging: "pages_messaging",
  pages_show_list: "pages_show_list",
  pages_manage_metadata: "pages_manage_metadata",
  pages_read_engagement: "pages_read_engagement",
  business_management: "business_management",
  instagram_basic: "instagram_basic",
  instagram_manage_messages: "instagram_manage_messages",
};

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

function CopyField({ label, value }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex items-center gap-2">
        <code className="flex-1 min-w-0 truncate text-xs bg-muted rounded-md px-2 py-2 select-all">{value}</code>
        <CopyButton text={value} />
      </div>
    </div>
  );
}

function Note({ tone = "info", children }) {
  const tones = {
    info: "bg-info/10 text-info border-info/25",
    warn: "bg-warning/10 text-warning border-warning/25",
    ok: "bg-success/10 text-success border-success/25",
    error: "bg-destructive/10 text-destructive border-destructive/25",
  };
  const Icon = tone === "ok" ? CheckCircle2 : tone === "info" ? Info : AlertTriangle;
  return (
    <div className={cn("flex gap-2 text-xs rounded-lg border p-3", tones[tone])}>
      <Icon className="w-4 h-4 shrink-0 mt-0.5" />
      <div className="space-y-1 min-w-0">{children}</div>
    </div>
  );
}

function Ext({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="text-primary hover:underline inline-flex items-center gap-0.5">
      {children}<ExternalLink className="w-3 h-3" />
    </a>
  );
}

function Steps({ items }) {
  return (
    <ol className="space-y-2 text-sm">
      {items.map((it, i) => (
        <li key={i} className="flex gap-2.5">
          <span className="w-5 h-5 rounded-full bg-primary/10 text-primary text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">{i + 1}</span>
          <div className="min-w-0">{it}</div>
        </li>
      ))}
    </ol>
  );
}

export default function MetaWizard({ open, onClose, clinicId, clinicName, initialStep = 0, onChanged }) {
  const [step, setStep] = useState(initialStep);
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [appId, setAppId] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [igAppSecret, setIgAppSecret] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [token, setToken] = useState("");
  const [tokenInfo, setTokenInfo] = useState(null);
  const [hookResults, setHookResults] = useState(null);
  const [found, setFound] = useState(null);
  const [igToken, setIgToken] = useState("");
  const [reg, setReg] = useState({}); // por número: { stage, code, pin, error }

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const app = status?.app;

  const refresh = useCallback(async () => {
    const res = await metaCall("status", { clinic_id: clinicId });
    if (res?.ok) { setStatus(res); onChanged?.(); return res; }
    toast({ title: "Não foi possível carregar a configuração", description: res?.message, variant: "destructive" });
    return null;
  }, [clinicId, onChanged]);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setFound(null); setHookResults(null); setTokenInfo(null); setToken(""); setAppSecret(""); setIgAppSecret(""); setWabaId(""); setIgToken("");
    refresh().then((res) => {
      if (res?.app) {
        setAppId(res.app.app_id || "");
        // abre no primeiro passo que ainda falta (a menos que o usuário tenha pedido um passo específico)
        if (initialStep === 0) {
          const hasChannel = (res.channels || []).some((c) => c.status !== "disconnected");
          setStep(!res.app.has_secret ? 2 : !res.app.has_token ? 3 : !res.app.webhook_subscribed ? 4 : !hasChannel ? 5 : 6);
        } else setStep(initialStep);
      } else setStep(initialStep);
    }).finally(() => setLoading(false));
  }, [open, clinicId, initialStep, refresh]);

  const run = async (key, fn) => {
    setBusy(key);
    try { return await fn(); } finally { setBusy(""); }
  };

  const saveApp = () => run("app", async () => {
    const res = await metaCall("save_app", { clinic_id: clinicId, app_id: appId, app_secret: appSecret, ig_app_secret: igAppSecret.trim() || undefined });
    if (res?.ok) {
      setAppSecret(""); setIgAppSecret("");
      toast({ title: `App conectado: ${res.app.app_name || res.app.app_id}` });
      await refresh();
      setStep(3);
    } else toast({ title: "Não foi possível validar o app", description: res?.message, variant: "destructive" });
  });

  const saveToken = () => run("token", async () => {
    const res = await metaCall("save_token", { clinic_id: clinicId, token });
    if (res?.ok) { setTokenInfo(res.token); setToken(""); await refresh(); }
    else toast({ title: "Token não aceito", description: res?.message, variant: "destructive" });
  });

  const registerHook = () => run("hook", async () => {
    const res = await metaCall("register_webhook", { clinic_id: clinicId });
    if (res?.ok) { setHookResults(res.results); await refresh(); }
    else toast({ title: "Não foi possível configurar o webhook", description: res?.message, variant: "destructive" });
  });

  const discover = () => run("discover", async () => {
    const res = await metaCall("discover", { clinic_id: clinicId, waba_id: wabaId.trim() || undefined });
    if (res?.ok) setFound(res);
    else toast({ title: "Não foi possível buscar as contas", description: res?.message, variant: "destructive" });
  });

  const toggleHumanAgent = (enabled) => run("human", async () => {
    const res = await metaCall("set_human_agent", { clinic_id: clinicId, enabled });
    if (res?.ok) await refresh();
    else toast({ title: "Não foi possível salvar", description: res?.message, variant: "destructive" });
  });

  const connect = (key, action, payload, okTitle) => run(key, async () => {
    const res = await metaCall(action, { clinic_id: clinicId, ...payload });
    if (res?.ok) { toast({ title: okTitle }); await refresh(); await discover(); return res; }
    toast({ title: "Não foi possível conectar", description: res?.message, variant: "destructive" });
    return null;
  });

  const regStep = (phoneId, patch) => setReg((r) => ({ ...r, [phoneId]: { ...(r[phoneId] || {}), ...patch } }));
  const doRegistration = (phoneId, stepName) => run(`reg-${phoneId}`, async () => {
    const cur = reg[phoneId] || {};
    const res = await metaCall("wa_registration", {
      clinic_id: clinicId, phone_number_id: phoneId, step: stepName, code: cur.code, pin: cur.pin,
    });
    if (!res?.ok) { regStep(phoneId, { error: res?.message || "Não foi possível concluir." }); return; }
    if (stepName === "request_code") regStep(phoneId, { stage: res.phone?.code_verification_status === "VERIFIED" ? "pin" : "code", error: "" });
    else if (stepName === "verify_code") regStep(phoneId, { stage: "pin", error: "" });
    else { regStep(phoneId, { stage: "done", error: "" }); toast({ title: "Número registrado no WhatsApp Cloud API" }); await discover(); }
  });

  const channels = status?.channels || [];
  const live = channels.filter((c) => c.status !== "disconnected");
  const has = (t) => live.some((c) => c.type === t);

  const canNext =
    step === 2 ? !!app?.has_secret :
    step === 3 ? !!app?.has_token :
    true;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Conectar WhatsApp, Messenger e Instagram — {clinicName}</DialogTitle>
        </DialogHeader>

        <div className="flex gap-1 flex-wrap">
          {STEPS.map((s, i) => (
            <button
              key={s} type="button" onClick={() => setStep(i)}
              className={cn(
                "text-[11px] px-2 py-1 rounded-full border transition-colors",
                i === step ? "bg-primary text-primary-foreground border-primary" : "bg-muted/50 text-muted-foreground border-transparent hover:bg-muted",
              )}
            >{i + 1}. {s}</button>
          ))}
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
        ) : (
          <div className="space-y-4 py-1">
            {step === 0 && (
              <>
                <p className="text-sm text-muted-foreground">
                  A conexão é feita uma vez por empresa. Cada empresa precisa do <b>próprio app na Meta</b> (não somos provedor oficial de tecnologia, então não dá para compartilhar um app entre clientes). Separe antes de começar:
                </p>
                <ul className="text-sm space-y-2 list-disc pl-5">
                  <li><b>Acesso de administrador ao Business Manager</b> do cliente (<Ext href="https://business.facebook.com/settings/people">business.facebook.com → Pessoas</Ext>). Se você ainda não tem, peça o convite ao dono do portfólio e aceite pelo e-mail.</li>
                  <li><b>WhatsApp:</b> um número que <u>não esteja ativo</u> no aplicativo WhatsApp / WhatsApp Business (se estiver, é preciso excluir a conta do número antes) e que consiga receber SMS ou ligação com o código. Também será pedida uma <b>forma de pagamento</b> na conta do WhatsApp Business — escolha com atenção a moeda da cobrança (dólar ou real), pois é difícil trocar depois.</li>
                  <li><b>Messenger:</b> a Página do Facebook da empresa.</li>
                  <li><b>Instagram:</b> conta profissional (comercial ou criador de conteúdo). Na hora de gerar o token será pedido login e verificação em duas etapas.</li>
                  <li>Para publicar o app a Meta exige um endereço de <b>Política de Privacidade</b> e de <b>Termos de Serviço</b> — este sistema já tem as duas páginas (passo 2).</li>
                </ul>
                <Note tone="info"><p>Dica: faça tudo logado com a conta que é administradora do portfólio empresarial da empresa. Isso evita pedidos de aprovação entre administradores.</p></Note>
              </>
            )}

            {step === 1 && (
              <>
                <Steps items={[
                  <>Acesse <Ext href="https://developers.facebook.com/apps/">developers.facebook.com/apps</Ext> e clique em <b>Criar app</b>.</>,
                  <>Dê um nome (ex.: “{clinicName} Atendimento”), informe um e-mail de contato e <b>selecione o portfólio empresarial</b> do cliente.</>,
                  <>Em <b>Casos de uso</b>, marque os três: <b>WhatsApp</b> (conectar-se com clientes pelo WhatsApp), <b>Messenger</b> (interagir com clientes no Messenger) e <b>Instagram</b> (gerenciar mensagens e conteúdo no Instagram). Conclua a criação.</>,
                  <>Vá em <b>Configurações do app → Básico</b> e preencha <b>URL da Política de Privacidade</b> e <b>URL dos Termos de Serviço</b> com os endereços abaixo. Defina também ícone e categoria e salve.</>,
                  <>No topo da página, mude o app do modo <b>Desenvolvimento</b> para <b>Ativo / Publicado</b> (“Live”). Sem isso a Meta não entrega mensagens de clientes reais.</>,
                  <>Se a Meta pedir confirmação de outro administrador (menu <b>Pedidos</b> no Business Manager), peça para ele aprovar.</>,
                ]} />
                <CopyField label="URL da Política de Privacidade" value={`${origin}/privacidade`} />
                <CopyField label="URL dos Termos de Serviço" value={`${origin}/termos`} />
                <CopyField label="URL de instruções de exclusão de dados (se pedida)" value={`${origin}/privacidade#exclusao-de-dados`} />
                <Note tone="warn"><p>Depois de configurar os casos de uso e publicar o app, o token do passo 4 deve ser gerado <b>novamente</b>: tokens gerados antes não carregam as permissões novas.</p></Note>
              </>
            )}

            {step === 2 && (
              <>
                <p className="text-sm text-muted-foreground">
                  No app, abra <b>Configurações do app → Básico</b>. Copie o <b>ID do aplicativo</b> e a <b>Chave secreta do aplicativo</b> (clique em “Mostrar”). A chave secreta fica guardada só no servidor e nunca volta para o navegador — ela é usada para conferir que cada mensagem recebida veio mesmo da Meta.
                </p>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">ID do aplicativo</label>
                    <Input value={appId} onChange={(e) => setAppId(e.target.value)} placeholder="Ex.: 123456789012345" inputMode="numeric" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Chave secreta do aplicativo {app?.has_secret && <span className="text-success font-normal">(já salva — deixe em branco para manter)</span>}</label>
                    <Input type="password" autoComplete="off" value={appSecret} onChange={(e) => setAppSecret(e.target.value)} placeholder={app?.has_secret ? "••••••••••••••••" : "Cole a chave secreta"} />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Chave secreta do app do Instagram (opcional) {app?.has_ig_secret && <span className="text-success font-normal">(já salva — deixe em branco para manter)</span>}</label>
                    <Input type="password" autoComplete="off" value={igAppSecret} onChange={(e) => setIgAppSecret(e.target.value)} placeholder={app?.has_ig_secret ? "••••••••••••••••" : "Só se for usar o Instagram"} />
                    <p className="text-[11px] text-muted-foreground">Fica em Instagram → Configuração da API com login do Instagram. O Instagram pode assinar as mensagens com esta chave em vez da principal; sem ela, as mensagens podem ser recusadas.</p>
                  </div>
                  <Button onClick={saveApp} disabled={busy === "app" || !appId || (!appSecret && !app?.has_secret)}>
                    {busy === "app" && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}Validar e salvar
                  </Button>
                  {app?.has_secret && <Note tone="ok"><p>App conectado: <b>{app.app_name || app.app_id}</b></p></Note>}
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <Steps items={[
                  <>Abra <Ext href="https://business.facebook.com/settings/system-users">Configurações do negócio → Usuários → Usuários do sistema</Ext> e clique em <b>Adicionar</b>. Nome “Atendimento”, função <b>Administrador</b>.</>,
                  <>Clique em <b>Adicionar ativos</b> e dê <b>controle total</b> a: o <b>Aplicativo</b> criado, a <b>Conta do WhatsApp</b>, a <b>Página</b> do Facebook e a <b>Conta do Instagram</b>.</>,
                  <>Clique em <b>Gerar token</b>: escolha o aplicativo, validade <b>Nunca</b> e marque <b>todas</b> as permissões abaixo.</>,
                  <>Copie o token (ele só aparece uma vez) e cole aqui.</>,
                ]} />
                <div className="flex flex-wrap gap-1">
                  {(status?.required_scopes || Object.keys(SCOPE_LABELS)).map((s) => (
                    <code key={s} className="text-[11px] bg-muted rounded px-1.5 py-0.5">{s}</code>
                  ))}
                </div>
                <Note tone="warn"><p>Gere o token <b>só depois</b> de criar o app com os três casos de uso e publicá-lo. Se alguma permissão estiver faltando na lista, volte, confirme os casos de uso e gere outro token.</p></Note>
                <div className="space-y-2">
                  <label className="text-xs font-medium">Token do usuário do sistema {app?.has_token && <span className="text-success font-normal">(já salvo — cole outro só se precisar trocar)</span>}</label>
                  <Textarea value={token} onChange={(e) => setToken(e.target.value.trim())} rows={3} autoComplete="off" placeholder="EAAB…" className="font-mono text-xs" />
                  <Button onClick={saveToken} disabled={busy === "token" || token.length < 20}>
                    {busy === "token" && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}Validar e salvar token
                  </Button>
                </div>
                {(tokenInfo || app?.token_info) && (() => {
                  const t = tokenInfo || app.token_info;
                  return t.missing_scopes?.length ? (
                    <Note tone="warn">
                      <p>Token salvo, mas faltam permissões — alguns canais podem não funcionar:</p>
                      <p>{t.missing_scopes.map((s) => <code key={s} className="mr-1 bg-white/60 rounded px-1">{s}</code>)}</p>
                      <p>Gere outro token marcando todas as permissões.</p>
                    </Note>
                  ) : (
                    <Note tone="ok"><p>Token válido com todas as permissões necessárias{t.never_expires ? " e sem data de expiração" : ""}.</p></Note>
                  );
                })()}
              </>
            )}

            {step === 4 && (
              <>
                <p className="text-sm text-muted-foreground">
                  O webhook é o endereço para onde a Meta envia cada mensagem recebida (em segundos). Um único endereço serve para WhatsApp, Messenger e Instagram. Clique no botão e o sistema configura tudo no seu app automaticamente.
                </p>
                {app && (
                  <div className="space-y-3">
                    <CopyField label="URL de retorno de chamada (Callback URL)" value={status.webhook_url} />
                    <CopyField label="Token de verificação (Verify token)" value={app.verify_token} />
                  </div>
                )}
                <Button onClick={registerHook} disabled={busy === "hook" || !app?.has_secret}>
                  {busy === "hook" ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Link2 className="w-4 h-4 mr-1" />}
                  Configurar webhook automaticamente
                </Button>
                {hookResults && (
                  <div className="space-y-1.5">
                    {hookResults.map((r) => (
                      <div key={r.object} className={cn("flex items-start gap-2 text-xs rounded-lg border p-2", r.ok ? "bg-success/10 border-success/25 text-success" : "bg-destructive/10 border-destructive/25 text-destructive")}>
                        {r.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                        <span><b>{{ whatsapp_business_account: "WhatsApp", page: "Messenger", instagram: "Instagram" }[r.object] || r.object}</b>{r.ok ? " — webhook configurado" : ` — ${r.message}`}</span>
                      </div>
                    ))}
                  </div>
                )}
                {app?.webhook_subscribed && !hookResults && <Note tone="ok"><p>Webhook já configurado para os três canais.</p></Note>}
                <details className="text-xs text-muted-foreground">
                  <summary className="cursor-pointer font-medium text-foreground">Se o automático falhar: configurar manualmente</summary>
                  <div className="mt-2 space-y-2">
                    <p>No painel do app, em cada produto (WhatsApp → Configuração, Messenger → Configurações, Instagram → Configuração da API), clique em <b>Editar</b> no webhook, cole a URL e o token acima e confirme. Depois inscreva o campo <b>messages</b> (no Messenger, também <b>message_echoes</b>, <b>message_reads</b>, <b>message_deliveries</b> e <b>messaging_postbacks</b>; no Instagram, também <b>message_echoes</b>, <b>messaging_seen</b> e <b>messaging_postbacks</b>).</p>
                    <p>A mensagem “não foi possível validar a URL” quase sempre é token de verificação digitado diferente.</p>
                  </div>
                </details>
              </>
            )}

            {step === 5 && (
              <>
                <p className="text-sm text-muted-foreground">
                  Busque as contas ligadas ao token e conecte as que esta empresa vai atender. Você pode conectar só um canal agora e voltar depois.
                </p>
                <Button onClick={discover} disabled={busy === "discover" || !app?.has_token} variant="outline">
                  {busy === "discover" ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Search className="w-4 h-4 mr-1" />}
                  Buscar minhas contas
                </Button>

                {found?.warnings?.length > 0 && (
                  <Note tone="warn">{found.warnings.map((w, i) => <p key={i}>{w}</p>)}</Note>
                )}
                {found && found.token?.missing_scopes?.length > 0 && (
                  <Note tone="warn"><p>O token está sem permissões: {found.token.missing_scopes.join(", ")}. Gere outro (passo 4).</p></Note>
                )}

                {found && (
                  <div className="space-y-4">
                    <section className="space-y-2">
                      <h4 className="text-sm font-semibold flex items-center gap-1.5"><CHANNELS.whatsapp.icon className={cn("w-4 h-4", CHANNELS.whatsapp.color)} />WhatsApp</h4>
                      {found.wabas.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma conta do WhatsApp Business encontrada. Confirme que ela foi adicionada como ativo do usuário do sistema (passo 4). O número é adicionado em <Ext href="https://business.facebook.com/wa/manage/phone-numbers/">WhatsApp Manager → Números de telefone</Ext>.</p>}
                      <details className="text-xs" open={found.wabas.length === 0}>
                        <summary className="cursor-pointer font-medium">Não apareceu? Informe o ID da conta do WhatsApp Business</summary>
                        <div className="mt-2 space-y-1">
                          <label htmlFor="meta-waba-id" className="text-muted-foreground">Número de cerca de 15 dígitos, em Configurações do negócio → Contas → Contas do WhatsApp. Não é o número de telefone nem o ID do telefone.</label>
                          <div className="flex gap-2">
                            <Input id="meta-waba-id" className="h-8 max-w-[220px]" value={wabaId} onChange={(e) => setWabaId(e.target.value)} inputMode="numeric" placeholder="Ex.: 102290129340398" />
                            <Button size="sm" variant="outline" onClick={discover} disabled={busy === "discover" || !wabaId.trim()}>Buscar esta conta</Button>
                          </div>
                        </div>
                      </details>
                      {found.wabas.map((w) => (
                        <div key={w.id} className="rounded-lg border border-border p-3 space-y-2">
                          <p className="text-xs text-muted-foreground">Conta: <b>{w.name}</b>{w.currency ? ` · cobrança em ${w.currency}` : ""}</p>
                          {w.phones.length === 0 && <p className="text-xs text-muted-foreground">Nenhum número nesta conta ainda. Adicione e verifique o número no WhatsApp Manager (o código chega por SMS ou ligação) e busque de novo.</p>}
                          {w.phones.map((p) => {
                            const connected = found.connected.some((c) => c.type === "whatsapp" && c.external_id === p.id);
                            const registered = p.platform_type === "CLOUD_API" && p.status === "CONNECTED";
                            const r = reg[p.id] || {};
                            const stage = registrationStage(p, r.stage);
                            return (
                              <div key={p.id} className="space-y-2">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <div>
                                    <p className="text-sm font-medium">{p.display_phone_number} <span className="text-muted-foreground font-normal">· {p.verified_name}</span></p>
                                    <p className="text-[11px] text-muted-foreground">{registered ? "Registrado no WhatsApp Cloud API" : "Ainda não registrado — conecte e conclua o registro"}</p>
                                  </div>
                                  {connected ? (
                                    <span className="text-xs text-success font-semibold flex items-center gap-1"><CheckCircle2 className="w-4 h-4" />Conectado</span>
                                  ) : (
                                    <Button size="sm" disabled={busy === `wa-${p.id}`} onClick={() => connect(`wa-${p.id}`, "connect_whatsapp", { waba_id: w.id, phone_number_id: p.id }, "WhatsApp conectado")}>
                                      {busy === `wa-${p.id}` && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}Conectar
                                    </Button>
                                  )}
                                </div>
                                {connected && !registered && stage !== "done" && (
                                  <div className="rounded-md bg-warning/10 border border-warning/25 p-3 space-y-2 text-xs text-warning">
                                    <p><b>Registrar o número:</b> {stage === "pin"
                                      ? "o número já está verificado. Falta só o PIN de 6 dígitos: crie um e guarde, ou use o atual se a verificação em duas etapas já estiver ligada."
                                      : "a Meta envia um código de 6 dígitos por SMS e depois pede um PIN de 6 dígitos (crie um e guarde — ele protege o número)."}</p>
                                    {stage === "start" && (
                                      <Button size="sm" variant="outline" disabled={busy === `reg-${p.id}`} onClick={() => doRegistration(p.id, "request_code")}>
                                        {busy === `reg-${p.id}` && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}Enviar código por SMS
                                      </Button>
                                    )}
                                    {stage === "code" && (
                                      <div className="flex gap-2">
                                        <Input className="h-8 w-36" placeholder="Código SMS" value={r.code || ""} onChange={(e) => regStep(p.id, { code: e.target.value })} inputMode="numeric" />
                                        <Button size="sm" disabled={busy === `reg-${p.id}`} onClick={() => doRegistration(p.id, "verify_code")}>Verificar</Button>
                                      </div>
                                    )}
                                    {stage === "pin" && (
                                      <div className="flex gap-2">
                                        <Input className="h-8 w-36" type="password" placeholder="PIN de 6 dígitos" value={r.pin || ""} onChange={(e) => regStep(p.id, { pin: e.target.value })} inputMode="numeric" maxLength={6} />
                                        <Button size="sm" disabled={busy === `reg-${p.id}`} onClick={() => doRegistration(p.id, "register")}>Registrar número</Button>
                                      </div>
                                    )}
                                    {r.error && <p className="text-destructive">{r.error}</p>}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </section>

                    <section className="space-y-2">
                      <h4 className="text-sm font-semibold flex items-center gap-1.5"><CHANNELS.messenger.icon className={cn("w-4 h-4", CHANNELS.messenger.color)} />Messenger (Páginas do Facebook)</h4>
                      {found.pages.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma Página encontrada. Adicione a Página como ativo do usuário do sistema (passo 4).</p>}
                      {found.pages.map((p) => {
                        const connected = found.connected.some((c) => c.type === "messenger" && c.external_id === p.id);
                        return (
                          <div key={p.id} className="rounded-lg border border-border p-3 flex items-center justify-between gap-2 flex-wrap">
                            <div>
                              <p className="text-sm font-medium">{p.name}</p>
                              {p.instagram && <p className="text-[11px] text-muted-foreground">Instagram ligado: @{p.instagram.username}</p>}
                            </div>
                            {connected ? (
                              <span className="text-xs text-success font-semibold flex items-center gap-1"><CheckCircle2 className="w-4 h-4" />Conectado</span>
                            ) : (
                              <Button size="sm" disabled={busy === `pg-${p.id}`} onClick={() => connect(`pg-${p.id}`, "connect_messenger", { page_id: p.id }, "Messenger conectado")}>
                                {busy === `pg-${p.id}` && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}Conectar
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </section>
                  </div>
                )}

                <section className="space-y-2">
                  <h4 className="text-sm font-semibold flex items-center gap-1.5"><CHANNELS.instagram.icon className={cn("w-4 h-4", CHANNELS.instagram.color)} />Instagram Direct</h4>
                  <Steps items={[
                    <>No painel do app, abra <b>Instagram → Configuração da API com login do Instagram</b>.</>,
                    <>Em <b>Gerar tokens de acesso</b>, clique em <b>Adicionar conta</b> e entre no Instagram do cliente (login + verificação em duas etapas). Se o app ainda estiver em modo desenvolvimento, adicione a conta como <b>testador</b> e aceite o convite no Instagram.</>,
                    <>Clique em <b>Gerar token</b>, copie e cole abaixo.</>,
                  ]} />
                  <Textarea value={igToken} onChange={(e) => setIgToken(e.target.value.trim())} rows={2} autoComplete="off" placeholder="Token do Instagram (IGAA…)" className="font-mono text-xs" />
                  <Button size="sm" disabled={busy === "ig" || igToken.length < 20 || !app?.has_secret}
                    onClick={async () => { const r = await connect("ig", "connect_instagram", { ig_token: igToken }, "Instagram conectado"); if (r) setIgToken(""); }}>
                    {busy === "ig" && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}Conectar Instagram
                  </Button>
                  <p className="text-[11px] text-muted-foreground">Esse token vale 60 dias; o sistema renova sozinho toda semana. Se o canal aparecer com erro, gere outro token e conecte de novo.</p>
                  <div className="rounded-lg bg-muted/50 p-3 text-xs space-y-1">
                    <p className="font-semibold">Mais de um Instagram na mesma empresa?</p>
                    <p className="text-muted-foreground">Repita os três passos acima para cada conta: gere o token da conta e conecte. Todas entram no mesmo Atendimento, e cada lead guarda por qual conta ele falou com vocês. Depois dê um apelido a cada uma em Integrações (ex.: “Instagram do projeto A”). A mesma conta não pode estar em duas empresas ao mesmo tempo.</p>
                    {live.filter((c) => c.type === "instagram").length > 0 && (
                      <p className="text-success">Já conectadas: {live.filter((c) => c.type === "instagram").map((c) => c.label || (c.username ? `@${c.username}` : c.name)).join(", ")}</p>
                    )}
                  </div>
                </section>

                {live.length > 0 && (
                  <Note tone="ok">
                    <p className="font-semibold">Canais conectados</p>
                    {live.map((c) => <p key={c.id}>{CHANNELS[c.type]?.label}: {c.label ? `${c.label} · ` : ""}{c.display_phone || (c.username ? `@${c.username}` : c.name)}</p>)}
                  </Note>
                )}
              </>
            )}

            {step === 6 && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {Object.entries(CHANNELS).map(([k, c]) => (
                    <div key={k} className={cn("rounded-lg border p-3 text-center", has(k) ? "border-success/25 bg-success/10" : "border-border bg-muted/30")}>
                      <c.icon className={cn("w-5 h-5 mx-auto mb-1", has(k) ? c.color : "text-muted-foreground")} />
                      <p className="text-xs font-semibold">{c.label}</p>
                      <p className="text-[11px] text-muted-foreground">{has(k) ? "Conectado" : "Não conectado"}</p>
                    </div>
                  ))}
                </div>
                <Steps items={[
                  <>De outro celular, mande uma mensagem para o número do WhatsApp, para a Página no Messenger e para o Instagram da empresa.</>,
                  <>Abra <b>Atendimento</b> no menu: a conversa deve aparecer em poucos segundos, e o contato entra na Triagem do CRM.</>,
                  <>Responda por lá e confira que a resposta chegou no celular.</>,
                ]} />
                {status?.media_storage === false && (
                  <Note tone="warn"><p><b>Arquivos desativados:</b> o armazenamento ainda não foi ligado neste sistema. As mensagens de texto funcionam, mas imagens, áudios e documentos não abrem nem podem ser enviados pelo Atendimento.</p></Note>
                )}
                {(has("messenger") || has("instagram")) && (
                  <label className="flex items-start gap-2 text-xs rounded-lg border border-border p-3 cursor-pointer">
                    <input type="checkbox" className="mt-0.5" checked={!!app?.human_agent} disabled={busy === "human"} onChange={(e) => toggleHumanAgent(e.target.checked)} />
                    <span><b>Responder em até 7 dias no Messenger e no Instagram.</b> <span className="text-muted-foreground">Ligue só depois que a Meta aprovar o recurso “Human Agent” na revisão do app; antes disso, ela recusa o envio. Desligado, o prazo é de 24 horas. Automações nunca usam essa extensão.</span></span>
                  </label>
                )}
                <details className="text-xs text-muted-foreground" open>
                  <summary className="cursor-pointer font-medium text-foreground">Se algo não funcionar</summary>
                  <ul className="mt-2 space-y-1.5 list-disc pl-4">
                    <li><b>Nada chega:</b> confira se o app está <b>publicado (Live)</b> e se o webhook mostra os três produtos configurados (passo 5).</li>
                    <li><b>WhatsApp “número não está na lista permitida”:</b> o app ainda usa o número de teste da Meta. Conecte o número real da empresa.</li>
                    <li><b>Messenger/Instagram só recebem de você e dos testadores:</b> sem “Acesso Avançado” a Meta só entrega mensagens de quem tem função no app. Para atender qualquer cliente é preciso passar o app pela Revisão da Meta (permissões <code>pages_messaging</code> e <code>instagram_manage_messages</code>) e ter a empresa verificada.</li>
                    <li><b>Instagram não entrega:</b> no Instagram, em Configurações → Mensagens e respostas de histórias → Ferramentas conectadas, ative <b>Permitir acesso às mensagens</b>.</li>
                    <li><b>Não consegue responder:</b> passaram 24 horas da última mensagem do cliente. No WhatsApp use um modelo aprovado; no Messenger/Instagram aguarde o cliente escrever de novo.</li>
                    <li><b>Canal com erro:</b> o token expirou ou foi revogado — gere outro (passos 4 ou 6) e reconecte.</li>
                  </ul>
                </details>
              </>
            )}
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" onClick={() => (step === 0 ? onClose() : setStep(step - 1))}>
            {step === 0 ? "Fechar" : <><ChevronLeft className="w-4 h-4 mr-1" />Voltar</>}
          </Button>
          {step < STEPS.length - 1 ? (
            <Button onClick={() => setStep(step + 1)} disabled={!canNext}>Continuar<ChevronRight className="w-4 h-4 ml-1" /></Button>
          ) : (
            <Button onClick={onClose}>Concluir</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
