import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LogIn, Mail, Lock, Loader2 } from "lucide-react";
import AuthLayout from "@/components/AuthLayout";
import GoogleIcon from "@/components/GoogleIcon";
import { safeReturnTo } from "@/lib/authReturnTo";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // 2º fator: depois da senha (ou do Google) o servidor manda um código por e-mail
  const [mfa, setMfa] = useState(() => new URLSearchParams(window.location.search).get("mfa") === "1");
  const [code, setCode] = useState("");
  const [googleEnabled, setGoogleEnabled] = useState(false);
  // Destino depois de entrar (só caminhos do próprio site).
  const returnTo = safeReturnTo();

  useEffect(() => {
    base44.auth.config().then((c) => setGoogleEnabled(!!c?.google)).catch(() => {});
    const err = new URLSearchParams(window.location.search).get("error");
    if (err) {
      setError(
        err === "google_denied" ? "Login com Google cancelado."
          : err === "signup_disabled" ? "Cadastro por conta própria desativado. Peça um convite."
          : "Não foi possível entrar com o Google. Tente de novo."
      );
    }
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const r = await base44.auth.loginViaEmailPassword(email, password);
      if (r?.mfa_required) { setMfa(true); return; }
      window.location.href = returnTo;
    } catch (err) {
      setError(err.message || "E-mail ou senha inválidos");
    } finally {
      setLoading(false);
    }
  };

  const handleMfa = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await base44.auth.verifyMfa(code.trim());
      window.location.href = returnTo;
    } catch (err) {
      setError(err.message || "Código inválido ou expirado");
    } finally {
      setLoading(false);
    }
  };

  const resendMfa = async () => {
    setError("");
    try { await base44.auth.resendMfa(); } catch (err) { setError(err.message || "Não foi possível reenviar o código"); }
  };

  const handleGoogle = () => {
    base44.auth.loginWithProvider("google", returnTo);
  };

  if (mfa) {
    return (
      <AuthLayout icon={Lock} title="Confirme seu acesso" subtitle="Enviamos um código de 6 dígitos para o seu e-mail">
        {error && (
          <div className="mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">{error}</div>
        )}
        <form onSubmit={handleMfa} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="mfa-code">Código</Label>
            <Input
              id="mfa-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              maxLength={6}
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/D/g, ""))}
              className="h-12 text-center text-lg tracking-widest"
              required
            />
          </div>
          <Button type="submit" className="w-full h-12 font-medium" disabled={loading || code.length !== 6}>
            {loading ? (<><Loader2 className="w-4 h-4 mr-2 animate-spin" />Verificando...</>) : "Confirmar"}
          </Button>
          <button type="button" onClick={resendMfa} className="w-full text-sm text-primary hover:underline">
            Reenviar código
          </button>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      icon={LogIn}
      title="Bem-vindo de volta"
      subtitle="Acesse sua conta"
      footer={
        <>
          Não tem uma conta?{" "}
          <Link
            to={"/register" + (returnTo !== "/" ? "?returnTo=" + encodeURIComponent(returnTo) : "")}
            className="text-primary font-medium hover:underline"
          >
            Criar conta
          </Link>
        </>
      }
    >
      {googleEnabled && (
        <>
          <Button
            variant="outline"
            className="w-full h-12 text-sm font-medium mb-6"
            onClick={handleGoogle}
          >
            <GoogleIcon className="w-5 h-5 mr-2" />
            Continuar com Google
          </Button>

          <div className="relative mb-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card px-3 text-muted-foreground">ou</span>
            </div>
          </div>
        </>
      )}

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">E-mail</Label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              autoFocus
              placeholder="seu@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="pl-10 h-12"
              required
            />
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Senha</Label>
            <Link to="/forgot-password" className="text-xs text-primary hover:underline">
              Esqueceu a senha?
            </Link>
          </div>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pl-10 h-12"
              required
            />
          </div>
        </div>
        <Button type="submit" className="w-full h-12 font-medium" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Entrando...
            </>
          ) : (
            "Entrar"
          )}
        </Button>
      </form>
    </AuthLayout>
  );
}