// Achar pessoas pelo nome, @, telefone ou cidade: usado na busca (Ctrl K) e no assistente.
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export const indiceBusca = (leads) => (leads || []).map((l) => ({ l, text: norm([l.full_name, l.name, l.handle, l.city, l.specialty].join(' ')), tel: `${l.sdr_phone || ''} ${l.whatsapp || ''}`.replace(/[^\d ]/g, '') }));
export function buscar(indice, q) {
  const words = norm(q).replace(/^@/, '').split(/\s+/).filter(Boolean);
  const digits = q.replace(/\D/g, '');
  if (!words.length) return [];
  return indice.filter((x) => words.every((w) => x.text.includes(w)) || (digits.length >= 4 && x.tel.includes(digits))).map((x) => x.l);
}
