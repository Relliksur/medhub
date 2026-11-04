import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { LogOut, Loader2, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/AuthContext";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/use-toast";

export default function UserProfile() {
  const { user, updateUser } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.data?.display_name || user.full_name || "");
      setPhone(user.data?.phone || "");
    }
  }, [user]);

  const handleSave = async () => {
    setLoading(true);
    try {
      await base44.auth.updateMe({
        display_name: fullName,
        phone,
      });
      updateUser({ display_name: fullName, phone });
      toast({ title: "Perfil atualizado", description: "Suas informações foram salvas." });
    } catch (err) {
      toast({ title: "Erro", description: err.message || "Não foi possível salvar.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = () => {
    navigate("/forgot-password");
  };

  const handleLogout = async () => {
    await base44.auth.logout();
  };

  const displayName = user?.data?.display_name || user?.full_name || "";
  const initials = (displayName || user?.email || "U")
    .split(" ")
    .map(n => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const roleLabel = user?.role === "master" ? "Master" : "Administrador";

  return (
    <div className="p-6 space-y-6 max-w-[800px] mx-auto">
      <div>
        <h1 className="text-2xl font-heading font-bold">Meu Perfil</h1>
        <p className="text-muted-foreground text-sm">Gerencie suas informações e preferências</p>
      </div>

      <div className="p-6 rounded-xl border border-border bg-card flex items-center gap-4">
        <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-2xl">{initials}</div>
        <div>
          <h2 className="text-xl font-heading font-bold">{displayName || "Usuário"}</h2>
          <p className="text-muted-foreground">{user?.email || ""}</p>
          <span className="text-xs font-semibold px-2 py-1 rounded-full bg-primary/10 text-primary mt-1 inline-block">{roleLabel}</span>
        </div>
      </div>

      <div className="p-6 rounded-xl border border-border bg-card space-y-4">
        <h3 className="font-heading font-semibold">Dados Pessoais</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome</Label>
            <Input type="text" value={fullName} onChange={e => setFullName(e.target.value)} className="mt-1" placeholder="Seu nome" />
          </div>
          <div>
            <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">E-mail</Label>
            <Input type="text" value={user?.email || ""} disabled className="mt-1 bg-muted" />
            <p className="text-xs text-muted-foreground mt-1">O e-mail não pode ser alterado.</p>
          </div>
          <div>
            <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Telefone</Label>
            <Input type="text" value={phone} onChange={e => setPhone(e.target.value)} className="mt-1" placeholder="(00) 00000-0000" />
          </div>
          <div>
            <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Cargo</Label>
            <Input type="text" value={roleLabel} disabled className="mt-1 bg-muted" />
          </div>
        </div>
        <Button onClick={handleSave} disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Salvando...
            </>
          ) : (
            "Salvar alterações"
          )}
        </Button>
      </div>

      <div className="p-6 rounded-xl border border-border bg-card space-y-3">
        <h3 className="font-heading font-semibold">Segurança</h3>
        <p className="text-xs text-muted-foreground">Você será redirecionado para a tela de recuperação de senha, onde receberá um link por e-mail para definir uma nova senha.</p>
        <Button variant="outline" className="w-full justify-start" onClick={handleChangePassword}>
          <KeyRound className="w-4 h-4 mr-2" />Alterar senha
        </Button>
      </div>

      <Button variant="destructive" className="w-full" onClick={handleLogout}><LogOut className="w-4 h-4 mr-2" />Sair da conta</Button>
    </div>
  );
}