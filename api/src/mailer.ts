// Envio de e-mails (códigos, redefinição de senha, convites).
export interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

// Resend (https://resend.com): uma chamada HTTP por e-mail.
export class ResendMailer implements Mailer {
  private apiKey: string;
  private from: string;
  private fetchFn: typeof fetch;
  constructor(apiKey: string, from: string, fetchFn: typeof fetch = fetch) {
    this.apiKey = apiKey;
    this.from = from;
    this.fetchFn = fetchFn;
  }
  async send(m: Mail): Promise<void> {
    const res = await this.fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: this.from, to: [m.to], subject: m.subject, text: m.text, ...(m.html ? { html: m.html } : {}) }),
    });
    if (!res.ok) throw new Error(`Falha ao enviar e-mail (${res.status})`);
  }
}

// Cloudflare Email Service (binding `send_email`, sem chave de API): nativo do Worker,
// desde que o domínio do remetente esteja habilitado em Email Sending na conta.
export interface CloudflareEmailBinding {
  send(message: { to: string; from: string; subject: string; html?: string; text?: string }): Promise<{ messageId: string }>;
}
export class CloudflareEmailMailer implements Mailer {
  private binding: CloudflareEmailBinding;
  private from: string;
  constructor(binding: CloudflareEmailBinding, from: string) {
    this.binding = binding;
    this.from = from;
  }
  async send(m: Mail): Promise<void> {
    await this.binding.send({ to: m.to, from: this.from, subject: m.subject, text: m.text, ...(m.html ? { html: m.html } : {}) });
  }
}

// Testes e desenvolvimento: guarda na memória.
export class MemoryMailer implements Mailer {
  sent: Mail[] = [];
  async send(m: Mail): Promise<void> {
    this.sent.push(m);
  }
  last(to?: string): Mail | undefined {
    return [...this.sent].reverse().find((m) => !to || m.to === to);
  }
}

// Sem provedor configurado: nunca imprime códigos/links (iriam para os logs).
export class UnconfiguredMailer implements Mailer {
  async send(): Promise<void> {
    throw new Error("Envio de e-mail não configurado (RESEND_API_KEY)");
  }
}

// ---------- textos (pt-BR) ----------
const sig = "\n\n— Equipe RubroCRM";

export const tpl = {
  signupCode: (code: string): Pick<Mail, "subject" | "text"> => ({
    subject: "Seu código de verificação RubroCRM",
    text: `Seu código de verificação é ${code}.\n\nEle vale por 10 minutos. Se não foi você, ignore este e-mail.${sig}`,
  }),
  mfaCode: (code: string): Pick<Mail, "subject" | "text"> => ({
    subject: "Código de acesso RubroCRM",
    text: `Seu código de acesso é ${code}.\n\nEle vale por 10 minutos. Se você não tentou entrar, troque sua senha.${sig}`,
  }),
  reset: (url: string): Pick<Mail, "subject" | "text"> => ({
    subject: "Redefinir sua senha RubroCRM",
    text: `Recebemos um pedido para redefinir sua senha.\n\nAbra o link (vale por 1 hora): ${url}\n\nSe não foi você, ignore este e-mail: sua senha continua a mesma.${sig}`,
  }),
  invite: (url: string, inviter: string): Pick<Mail, "subject" | "text"> => ({
    subject: "Você foi convidado para o RubroCRM",
    text: `${inviter} convidou você para o RubroCRM.\n\nDefina sua senha pelo link (vale por 7 dias): ${url}\n\nSe preferir, entre com sua conta Google usando este mesmo e-mail.${sig}`,
  }),
  alreadyRegistered: (url: string): Pick<Mail, "subject" | "text"> => ({
    subject: "Tentativa de cadastro no RubroCRM",
    text: `Alguém tentou criar uma conta com este e-mail, mas ele já está cadastrado.\n\nSe foi você, entre normalmente ou redefina a senha: ${url}\n\nSe não foi você, ignore este e-mail.${sig}`,
  }),
};
