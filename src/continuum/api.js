// Conversa com o servidor. A sessão vai num cookie que o JavaScript não enxerga.
export class ErroApi extends Error {
  constructor(status, corpo) {
    super(corpo?.message || 'Não foi possível falar com o servidor. Confira a internet e tente de novo.');
    this.status = status;
    this.codigo = corpo?.error;
    this.corpo = corpo;
  }
}
let aoPerderSessao = () => {};
export const quandoPerderSessao = (f) => { aoPerderSessao = f; };

export async function api(metodo, caminho, corpo, extra) {
  let r;
  try {
    r = await fetch(`/api/continuum${caminho}`, { method: metodo, credentials: 'same-origin', headers: corpo === undefined ? {} : { 'Content-Type': 'application/json' }, body: corpo === undefined ? undefined : JSON.stringify(corpo), ...extra });
  } catch { throw new ErroApi(0); }
  const dados = await r.json().catch(() => null);
  if (!r.ok) {
    if (r.status === 401 && dados?.error === 'unauthenticated') aoPerderSessao();
    throw new ErroApi(r.status, dados);
  }
  return dados;
}
