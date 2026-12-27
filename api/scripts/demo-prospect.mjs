// Dados FICTÍCIOS da prospecção para a demonstração local (nomes, telefones e conversas inventados).
const day = (n) => new Date(Date.now() + n * 864e5 - 3 * 36e5).toISOString().slice(0, 10);
const J = JSON.stringify;
const NAMES = ["Ana Prado", "Bruno Salles", "Carla Nogueira", "Diego Antunes", "Elisa Barros", "Fábio Queiroz", "Gisele Moura", "Heitor Lins", "Isabela Rocha", "Jonas Pacheco", "Karen Vidal", "Lucas Torres", "Marina Falcão", "Nelson Brito", "Olívia Campos", "Paulo Resende", "Quésia Leal", "Rafael Dutra", "Sílvia Amaral", "Tiago Freire", "Úrsula Pires", "Vítor Maia", "Wanda Couto", "Yuri Sampaio"];
const SPEC = ["Ortopedia", "Neurocirurgia", "Reumatologia", "Fisiatria", "Dor", "Dermatologia"];
const CITY = ["Curitiba", "Goiânia", "Recife", "Uberlândia", "Campinas", "Natal"];
const PH = ["encontrado", "validado", "ativacao", "fu-ativacao-1", "mapeamento", "direcionamento", "whatsapp", "follow-infinito", "reativacao", "descartado"];
const ST = ["novo", "cadencia", "conversando", "ligacao-marcada", "agendado", "no-show", "compareceu", "negociacao", "contrato", "venda"];
const script = (n) => J({ secoes: [
  { t: "1. Abertura", x: `"Oi, Dr(a). ${n}? Aqui é o Rubens, da equipe do Dr. Adriano. **Te pego num bom momento?** Prometo dois minutos."` },
  { t: "2. Contexto", x: "- \"Você atende onde hoje? Tem consultório próprio?\"\n- \"Seu fluxo é maior de particular ou de convênio?\"\n- \"Como os pacientes chegam até você?\"" },
  { t: "3. Dor e implicação", x: "- \"O que mais te trava hoje para crescer no particular?\"\n- \"Quantos pacientes ficam no meio do caminho entre a consulta e o tratamento?\"\n- \"Se isso continuar igual por um ano, o que acontece?\"" },
  { t: "4. Agendamento", x: "Conferir a agenda antes. Oferecer dois horários.\n\n\"Faz sentido conversar 30 minutos com o Dr. Adriano para ver se o modelo encaixa no seu consultório?\"" },
] });

export function demoProspect(ins) {
  const out = [];
  let t = 0;
  const touch = (c, lead, type, d, time, text, channel, by) => out.push(ins("ProspectTouch", { id: `T${++t}`, clinic_id: c, holding_id: "H1", lead_id: lead, type, date: day(d), time, text, channel, by_who: by === "lead" ? "lead" : "equipe", by_label: by === "lead" ? null : "Dra. Ana (admin)" }));
  NAMES.forEach((full, i) => {
    const [first] = full.split(" ");
    const c = i % 4 === 3 ? "C2" : "C1";
    const ig = i < 12;
    const id = `L${i + 1}`;
    const handle = `dr.${full.toLowerCase().normalize("NFD").replace(/[^a-z ]/g, "").replace(" ", ".")}`;
    const base = { id, clinic_id: c, holding_id: "H1", handle, name: first, full_name: full, specialty: SPEC[i % 6], city: CITY[i % 6], accounts: i % 5 === 0 ? null : J(["dr_exemplo"]), touch_count: 2 };
    if (ig) {
      const phase = PH[i % 10];
      const early = i % 10 < 2;
      const replied = [4, 5].includes(i % 10);
      out.push(ins("ProspectLead", { ...base, phase, last_out_date: early ? null : day(-3), last_in_date: replied ? day(-1) : null, last_speaker: early ? null : replied ? "lead" : "us", last_interaction: early ? null : day(replied ? -1 : -3), whatsapp: phase === "whatsapp" ? "(41) 90000-1234" : null }));
      if (!early) touch(c, id, "msg-ativacao", -3, "10:12", `Oi ${first}, tudo bem?\nComo estão os atendimentos aí em ${CITY[i % 6]}?`, "instagram");
      if (replied) touch(c, id, "resposta-lead", -1, "19:40", "Oi! Tudo bem, e você? Aqui está corrido, mais convênio do que eu gostaria.", "instagram", "lead");
    } else {
      const st = ST[(i - 12) % 10];
      const wait = st === "conversando" || st === "negociacao";
      out.push(ins("ProspectLead", { ...base, phase: i === 14 ? null : "sdr", sdr_stage: st, sdr_phone: `55419${String(80000000 + i * 1311)}`, sdr_origin: i % 2 ? "referido" : "social-selling", sdr_closer: i % 3 ? "Rubens" : "Dr. Adriano", sdr_entry_date: day(-6), sdr_last_speech_date: day(wait ? 0 : -2), sdr_last_speaker: wait ? "lead" : "us", sdr_next_date: day(st === "cadencia" ? -1 : 2), sdr_next_action: "Próximo toque da cadência", sdr_meeting_date: st === "agendado" ? day(i % 2 ? -2 : 1) : null, last_interaction: day(-1), sdr_extra: st === "contrato" ? J({ deal: { value: 18000, status: "Contrato enviado" } }) : null }));
      touch(c, id, "wa-followup", -2, "09:30", `Dr(a). ${first}, bom dia! Aqui é o Rubens, da equipe do Dr. Adriano.\nTentei te ligar agora há pouco. Qual o melhor horário para falarmos?`, "whatsapp");
      if (wait) touch(c, id, "lead-respondeu", 0, "08:15", "Bom dia! Pode ser hoje depois das 17h.", "whatsapp", "lead");
      if (i < 20) out.push(ins("CallQueueItem", { id: `Q${i}`, clinic_id: c, holding_id: "H1", lead_id: id, name: `Dr(a). ${full}`, wa: `(41) 98000-${1000 + i}`, origin: i % 2 ? "referido" : "social-selling", closer: "Rubens", priority: i % 3 === 0 ? 1 : 2, status: i === 19 ? "pausado" : "ativo", attempts: i % 3, blocks: "[]", next_date: i === 18 ? day(1) : i === 19 ? null : day(-(i % 3)), next_block: ["9h", "13h", "17h"][i % 3], position: i, script: i === 17 ? null : script(first), info: `**${SPEC[i % 6]}** em ${CITY[i % 6]}\n**Pediu:** entender como estruturar planos de acompanhamento.\n**Atenção:** prefere falar no fim da tarde.`, msg: `Dr(a). ${first}, bom dia! Aqui é o Rubens, da equipe do Dr. Adriano. / Tentei te ligar agora há pouco. / Qual o melhor horário para falarmos?` }));
    }
  });
  for (let d = 0; d < 14; d++) for (let k = 0; k < 4 + ((d * 7) % 11); k++) touch("C1", "L3", k % 4 === 3 ? "resposta-lead" : "msg-followup", -d, "11:00", null, "instagram", k % 4 === 3 ? "lead" : undefined);
  const ev = (id, d, time, end, owner, title, status, lead) => out.push(ins("AgendaEvent", { id, clinic_id: "C1", date: day(d), time, end_time: end, owner, kind: "reuniao", title, status, lead_id: lead }));
  ev("E1", 0, "10:00", "10:30", "rubens", "Reunião com Isabela Rocha", "confirmado", "L9");
  ev("E2", 0, "16:00", "17:00", "adriano", "Onboarding de Nelson Brito", "confirmado", "L14");
  ev("E3", 2, "14:00", "14:30", "adriano", "Reunião com Sílvia Amaral", "pendente", "L19");
  const note = (n, data) => out.push(ins("OpsNote", { id: `N${-n}`, clinic_id: "C1", holding_id: "H1", collection: "diario", doc_id: day(n), data: J({ data: day(n), ...data }), version: 1 }));
  note(0, { check0831: { hora: "08:33", leads: "nada de lead" }, referidosLote2: { hora: "08:40", listas: "Ana Prado e mais 4 contatos", salvosWhatsApp: 5, semWhatsApp: ["Dr. Exemplo Um", "Dr. Exemplo Dois"], pendente: "confirmar quem indicou o último nome" }, envios: { a: { nome: "Dr. Nelson Brito", texto: "Bom dia, Dr. Nelson! / Passando para lembrar do nosso onboarding hoje, às 16h.", status: "enviado", quando: "09:01" } } });
  note(-1, { check0831: { hora: "08:32", leads: "nada de lead novo" }, check0931: { hora: "09:32", leads: "nada de lead" }, fechamento: { hora: "18:40", ligacoes: "3 feitas, 1 atendida", amanha: "retomar os dois de Curitiba" } });
  return out;
}
