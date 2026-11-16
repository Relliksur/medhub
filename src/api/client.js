// Cliente da API do MedHub (substitui o SDK da Base44).
//
// Mantém a MESMA interface que as telas já usam — base44.entities.X.filter(...),
// base44.auth.me(), base44.functions.invoke(...) — para o resto do sistema não mudar.
// Tudo vai para o mesmo endereço do site (/api/...), com o cookie de sessão HttpOnly.

export class ApiError extends Error {
  constructor(status, data, fallback) {
    super((data && (data.message || data.error)) || fallback || `Erro ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    // formato que as telas já esperam (vinha do axios): e.response.data
    this.response = { status, data };
  }
}

async function http(method, path, body, { form } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: form || body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
  } catch {
    throw new ApiError(0, null, 'Sem conexão com o servidor. Verifique sua internet.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* resposta sem corpo */ }
  if (!res.ok) throw new ApiError(res.status, data, `Erro ${res.status}`);
  return data;
}

// ---------- entidades ----------
// Intervalos do "tempo real" (consulta leve ao servidor; cresce quando nada muda).
// Atendimento é rápido; permissões mudam raramente.
const BASE_DELAY = { Conversation: 4000, Message: 4000, Role: 60000 };
const DEFAULT_DELAY = 15000;
const BACKOFF_STEPS = [1, 1, 2, 3, 5, 8]; // multiplicadores após respostas vazias seguidas
// teto do espaçamento: Atendimento no máximo 3× (≈12 s de espera pior caso); permissões 3× (≈3 min)
const MAX_MULT = { Conversation: 3, Message: 3, Role: 3 };

const pollers = new Map();

function startPoller(entity) {
  const p = {
    entity,
    subs: new Set(),
    since: null,
    empties: 0,
    timer: null,
    stopped: false,
    seen: new Map(), // id -> updated_date (evita repetir eventos do trecho de sobreposição)
  };
  const base = BASE_DELAY[entity] ?? DEFAULT_DELAY;

  const schedule = () => {
    if (p.stopped) return;
    clearTimeout(p.timer);
    const mult = Math.min(BACKOFF_STEPS[Math.min(p.empties, BACKOFF_STEPS.length - 1)], MAX_MULT[entity] ?? 8);
    p.timer = setTimeout(tick, base * mult);
  };

  const tick = async () => {
    if (p.stopped) return;
    // aba escondida: não consulta (economiza o servidor); retoma ao voltar
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') { p.timer = null; return; }
    try {
      const r = await http('POST', `/api/entities/${entity}/changes`, { since: p.since, limit: 100 });
      let fresh = 0;
      if (p.since) {
        for (const ev of r.events || []) {
          const stamp = ev.data?.updated_date;
          if (stamp && p.seen.get(ev.id) === stamp) continue;
          if (stamp) p.seen.set(ev.id, stamp);
          fresh++;
          for (const cb of [...p.subs]) {
            try { cb(ev); } catch (e) { console.error('subscribe callback:', e); }
          }
        }
        if (p.seen.size > 500) p.seen = new Map([...p.seen].slice(-200));
      }
      p.since = r.next || p.since;
      p.empties = fresh > 0 ? 0 : p.empties + 1;
      // continuação imediata se o servidor cortou a lista no limite
      if ((r.events || []).length >= 100) { p.timer = setTimeout(tick, 200); return; }
    } catch (e) {
      if (e.status === 401 || e.status === 403) { p.stopped = true; return; } // sessão acabou
      p.empties = BACKOFF_STEPS.length; // erro de rede: espera mais
    }
    schedule();
  };

  p.onVisible = () => {
    if (document.visibilityState === 'visible' && !p.stopped) { p.empties = 0; clearTimeout(p.timer); tick(); }
  };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', p.onVisible);
  p.timer = setTimeout(tick, 0);
  return p;
}

function stopPoller(p) {
  p.stopped = true;
  clearTimeout(p.timer);
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', p.onVisible);
}

function subscribe(entity, callback) {
  let p = pollers.get(entity);
  if (!p || p.stopped) { p = startPoller(entity); pollers.set(entity, p); }
  p.subs.add(callback);
  return () => {
    p.subs.delete(callback);
    if (p.subs.size === 0) { stopPoller(p); if (pollers.get(entity) === p) pollers.delete(entity); }
  };
}

function entityApi(name) {
  const call = (op, body) => http('POST', `/api/entities/${name}/${op}`, body ?? {});
  return {
    list: (sort, limit, skip, fields) => call('list', { sort, limit, skip, fields }),
    filter: (query, sort, limit, skip, fields) => call('filter', { query, sort, limit, skip, fields }),
    get: (id) => call('get', { id }),
    create: (data) => call('create', { data }),
    update: (id, data) => call('update', { id, data }),
    delete: (id) => call('delete', { id }),
    deleteMany: (query) => call('deleteMany', { query }),
    updateMany: (query, data) => call('updateMany', { query, data }),
    bulkCreate: (items) => call('bulkCreate', { items }),
    bulkUpdate: (items) => call('bulkUpdate', { items }),
    subscribe: (callback) => subscribe(name, callback),
  };
}

const entities = new Proxy({}, {
  get: (_t, name) => (typeof name === 'string' ? entityApi(name) : undefined),
});

// ---------- autenticação ----------
const loginUrl = (returnTo) => '/login' + (returnTo && returnTo !== '/' ? `?returnTo=${encodeURIComponent(returnTo)}` : '');

// aceita caminho ou endereço completo do mesmo site; qualquer outra coisa vira "/"
function toPath(urlOrPath) {
  try {
    const u = new URL(urlOrPath, window.location.origin);
    if (u.origin !== window.location.origin) return '/';
    const p = u.pathname + u.search;
    return p.startsWith('//') || p.includes('\\') ? '/' : p;
  } catch { return '/'; }
}

const auth = {
  me: () => http('GET', '/api/auth/me'),
  updateMe: (data) => http('POST', '/api/auth/me', data),
  isAuthenticated: async () => { try { await http('GET', '/api/auth/me'); return true; } catch { return false; } },
  config: () => http('GET', '/api/auth/config'),

  // retorna { ok, mfa_required }: com 2º fator ligado, falta confirmar o código (verifyMfa)
  loginViaEmailPassword: (email, password) => http('POST', '/api/auth/login', { email, password }),
  verifyMfa: (code) => http('POST', '/api/auth/mfa/verify', { code }),
  resendMfa: () => http('POST', '/api/auth/mfa/resend', {}),

  register: ({ email, password }) => http('POST', '/api/auth/register', { email, password }),
  verifyOtp: ({ email, otpCode }) => http('POST', '/api/auth/verify-otp', { email, otpCode }),
  resendOtp: (email) => http('POST', '/api/auth/resend-otp', { email }),
  resetPasswordRequest: (email) => http('POST', '/api/auth/reset-password-request', { email }),
  resetPassword: ({ resetToken, newPassword }) => http('POST', '/api/auth/reset-password', { resetToken, newPassword }),

  loginWithProvider: (provider, returnTo = '/') => {
    if (provider !== 'google') throw new Error('Provedor de login não suportado.');
    window.location.href = `/api/auth/google/start?returnTo=${encodeURIComponent(toPath(returnTo))}`;
  },
  // a sessão fica num cookie HttpOnly: não há token para o JavaScript guardar
  setToken: () => {},

  logout: async () => {
    for (const p of pollers.values()) stopPoller(p);
    pollers.clear();
    try { await http('POST', '/api/auth/logout', {}); } catch { /* já estava deslogado */ }
    window.location.href = '/login';
  },
  redirectToLogin: (returnUrl) => { window.location.href = loginUrl(returnUrl ? toPath(returnUrl) : '/'); },
};

const users = {
  inviteUser: (email, role) => http('POST', '/api/auth/invite', { email, role }),
};

// ---------- funções do servidor e arquivos ----------
const functions = {
  // mesmo retorno do SDK antigo: { data }
  invoke: async (name, body) => ({ data: await http('POST', `/api/functions/${name}`, body ?? {}) }),
};

const integrations = {
  Core: {
    UploadFile: async ({ file }) => {
      const form = new FormData();
      form.append('file', file);
      return http('POST', '/api/upload', undefined, { form });
    },
  },
};

export const api = { entities, auth, users, functions, integrations };
export default api;
