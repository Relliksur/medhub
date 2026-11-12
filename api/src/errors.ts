export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message?: string) {
    super(message ?? code);
    this.status = status;
    this.code = code;
  }
}
export const forbidden = (msg = "Acesso negado") => new HttpError(403, "forbidden", msg);
export const notFound = (msg = "Registro não encontrado") => new HttpError(404, "not_found", msg);
export const badRequest = (code: string, msg?: string) => new HttpError(400, code, msg);

export class RateLimitError extends HttpError {
  retryAfter: number;
  constructor(retryAfter: number) {
    super(429, "rate_limited", "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
    this.retryAfter = retryAfter;
  }
}
