import React, { useState } from "react";
import { Loader2, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { useClinic } from "@/lib/ClinicContext";

export default function OnboardingWizard() {
  const { user } = useAuth();
  const { reload } = useClinic();
  const [form, setForm] = useState({ fullName: "", holdingName: "", clinicName: "", specialty: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async () => {
    if (!form.holdingName.trim() || !form.clinicName.trim()) return;
    setLoading(true);
    setError("");
    try {
      if (form.fullName.trim()) {
        await base44.auth.updateMe({ display_name: form.fullName.trim() });
      }

      const holding = await base44.entities.Holding.create({
        name: form.holdingName,
        master_user_id: user.id,
        status: "active",
      });

      await base44.auth.updateMe({ holding_id: holding.id });

      const clinic = await base44.entities.Organization.create({
        name: form.clinicName,
        holding_id: holding.id,
        status: "active",
        onboarding_data: { specialty: form.specialty },
      });

      await base44.auth.updateMe({
        holding_id: holding.id,
        clinic_ids: [clinic.id],
      });

      await base44.entities.ClinicMember.create({
        email: user.email,
        user_id: user.id,
        holding_id: holding.id,
        organization_id: clinic.id,
        role: "admin",
        status: "active",
      });

      reload();
    } catch (err) {
      console.error("Onboarding error:", err);
      setError(err.message || "Erro ao configurar sua clínica. Tente novamente.");
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-center min-h-[calc(100vh-4rem)] p-6">
      <div className="w-full max-w-lg">
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <Stethoscope className="w-8 h-8 text-primary" />
          </div>
          <h1 className="text-2xl font-heading font-bold">Bem-vindo ao MedHub</h1>
          <p className="text-muted-foreground text-sm mt-1">Vamos configurar sua clínica para começar a usar o sistema.</p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
            {error}
          </div>
        )}

        <div className="space-y-4 p-6 rounded-xl border border-border bg-card">
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Seu Nome</label>
            <input
              type="text"
              value={form.fullName}
              onChange={e => setForm({ ...form, fullName: e.target.value })}
              className="w-full mt-1 px-3 py-2.5 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none"
              placeholder="Ex: João Silva"
              disabled={loading}
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome do Grupo / Holding *</label>
            <input
              type="text"
              value={form.holdingName}
              onChange={e => setForm({ ...form, holdingName: e.target.value })}
              className="w-full mt-1 px-3 py-2.5 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none"
              placeholder="Ex: Grupo Saúde SP"
              disabled={loading}
            />
            <p className="text-xs text-muted-foreground mt-1">A holding é o grupo que gerencia uma ou mais clínicas.</p>
          </div>

          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Nome da Clínica *</label>
            <input
              type="text"
              value={form.clinicName}
              onChange={e => setForm({ ...form, clinicName: e.target.value })}
              className="w-full mt-1 px-3 py-2.5 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none"
              placeholder="Ex: Clínica Centro"
              disabled={loading}
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Especialidade Principal</label>
            <input
              type="text"
              value={form.specialty}
              onChange={e => setForm({ ...form, specialty: e.target.value })}
              className="w-full mt-1 px-3 py-2.5 text-sm rounded-lg border border-border focus:ring-2 focus:ring-ring outline-none"
              placeholder="Ex: Odontologia, Estética, Psicologia..."
              disabled={loading}
            />
          </div>

          <Button
            className="w-full h-11"
            onClick={handleSubmit}
            disabled={loading || !form.holdingName.trim() || !form.clinicName.trim() || !form.fullName.trim()}
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Configurando...
              </>
            ) : (
              "Criar minha clínica"
            )}
          </Button>
        </div>

        <p className="text-center text-xs text-muted-foreground mt-4">
          Você poderá adicionar mais clínicas e convidar membros da equipe depois.
        </p>
      </div>
    </div>
  );
}