export const periodOptions = [
  { value: "today", label: "Hoje" },
  { value: "yesterday", label: "Ontem" },
  { value: "7", label: "Últimos 7 dias" },
  { value: "30", label: "Últimos 30 dias" },
  { value: "90", label: "Últimos 90 dias" },
  { value: "all", label: "Desde o início" },
];

// Contact.entered_date is stored as a plain "YYYY-MM-DD" string, no time or timezone. Doing
// `new Date("2026-09-14")` parses that as UTC midnight, which in a timezone behind UTC (like
// Brazil's) rolls back to the PREVIOUS local day — exactly the kind of off-by-one that would
// show yesterday's leads as "the day before" during a daily standup. So every date here is
// compared as a plain string ("YYYY-MM-DD"), never round-tripped through the Date object.
// Full timestamps (ISO with time) are safe to pass through `new Date()` first, which converts
// them to the viewer's local calendar day.
export const toDateStr = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export const getDateRange = (period) => {
  const todayStr = toDateStr(new Date());
  if (period === "all") return { startStr: null, endStr: null };
  if (period === "today") return { startStr: todayStr, endStr: todayStr };
  if (period === "yesterday") {
    const y = new Date();
    y.setDate(y.getDate() - 1);
    const yStr = toDateStr(y);
    return { startStr: yStr, endStr: yStr };
  }
  const start = new Date();
  start.setDate(start.getDate() - Number(period));
  return { startStr: toDateStr(start), endStr: todayStr };
};
