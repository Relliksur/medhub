import React from "react";
import { Outlet } from "react-router-dom";
import { FlowProvider } from "@/lib/FlowContext";
import FlowPage from "@/components/flow/FlowPage";

// Os dados do fluxo são carregados uma vez e ficam ao navegar entre Social, Atendimento, Vendas e Pós-vendas.
export function FlowLayout() {
  return <FlowProvider><Outlet /></FlowProvider>;
}

export default function Flow({ module }) {
  return <FlowPage key={module} module={module} />;
}
