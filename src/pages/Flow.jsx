import React from "react";
import FlowPage from "@/components/flow/FlowPage";

export default function Flow({ module }) {
  return <FlowPage key={module} module={module} />;
}
