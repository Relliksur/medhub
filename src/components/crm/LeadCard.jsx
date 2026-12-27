import React from "react";
import { Phone, ListTodo, Star, MessageCircle, Instagram, Facebook } from "lucide-react";

const qualityConfig = {
  gold: { label: "Ouro", text: "text-warning", bg: "bg-warning/10", star: "#f59e0b" },
  silver: { label: "Prata", text: "text-muted-foreground/70", bg: "bg-muted", star: "#94a3b8" },
  bronze: { label: "Bronze", text: "text-warning", bg: "bg-warning/10", star: "#c2410c" },
};

const sourceIcon = (label = "") => (label.startsWith("Instagram") ? Instagram : label.startsWith("Messenger") ? Facebook : label.startsWith("WhatsApp") ? MessageCircle : null);

export default function LeadCard({ lead, members = [] }) {
  const q = qualityConfig[lead.quality] || qualityConfig.bronze;
  const owner = members.find(m => m.user_id === lead.owner_id);
  const ownerName = owner ? (owner.display_name || owner.email) : null;
  const ownerInitials = ownerName ? ownerName.trim().split(/\s+/).map(p => p[0]).join("").slice(0, 2).toUpperCase() : "?";

  return (
    <div className="p-3 rounded-lg bg-card border border-border hover:shadow-md hover:border-primary/30 transition-all cursor-pointer">
      <div className="flex items-start justify-between mb-2">
        <p className="text-sm font-medium leading-tight">{lead.name}</p>
        <Star className="w-3.5 h-3.5 shrink-0" fill={q.star} style={{ color: q.star }} />
      </div>
      <div className="flex items-center gap-1.5 mb-2">
        <span className={`w-4.5 h-4.5 rounded-full flex items-center justify-center text-[8px] font-semibold shrink-0 ${ownerName ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`} style={{ width: 18, height: 18 }}>
          {ownerName ? ownerInitials : "—"}
        </span>
        <span className={`text-[11px] truncate ${ownerName ? "text-muted-foreground" : "text-muted-foreground/60 italic"}`}>
          {ownerName || "Sem responsável"}
        </span>
      </div>
      <div className="flex items-center gap-1 text-xs text-muted-foreground mb-2">
        <Phone className="w-3 h-3" />
        {lead.phone || (lead.instagram ? `@${lead.instagram}` : "—")}
      </div>
      {lead.source_channel_label && (() => {
        const I = sourceIcon(lead.source_channel_label);
        return (
          <div className="flex items-center gap-1 text-[11px] text-muted-foreground mb-2 min-w-0" title={`Chegou por ${lead.source_channel_label}`}>
            {I && <I className="w-3 h-3 shrink-0" />}
            <span className="truncate">{lead.source_channel_label.replace(/^(WhatsApp|Instagram|Messenger) · /, "")}</span>
          </div>
        );
      })()}
      {lead.tags?.length > 0 && (
        <div className="flex gap-1 flex-wrap mb-2">
          {lead.tags.slice(0, 2).map(tag => (
            <span key={tag} className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-muted text-muted-foreground">{tag}</span>
          ))}
          {lead.tags.length > 2 && <span className="text-[10px] text-muted-foreground">+{lead.tags.length - 2}</span>}
        </div>
      )}
      <div className="flex items-center justify-between pt-2 border-t border-border">
        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${q.bg} ${q.text}`}>{q.label}</span>
        {lead.tasks > 0 && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <ListTodo className="w-3 h-3" />
            {lead.tasks}
          </span>
        )}
      </div>
    </div>
  );
}