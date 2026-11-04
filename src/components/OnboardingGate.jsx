import React from "react";
import { useClinic } from "@/lib/ClinicContext";
import OnboardingWizard from "@/components/OnboardingWizard";

export default function OnboardingGate({ children }) {
  const { loading, clinics, isMaster } = useClinic();

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  if (isMaster) return children;
  if (clinics.length > 0) return children;

  return <OnboardingWizard />;
}