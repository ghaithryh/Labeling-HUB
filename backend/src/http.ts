import type { HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import { AuthError, principalFromRequest } from './auth';
import type { Principal } from './authz';
import { config } from './config';
import { GraphError } from './graph';

const json = (status: number, body: unknown): HttpResponseInit => ({
  status,
  jsonBody: body,
  headers: {
    'Access-Control-Allow-Origin': config().allowedOrigin,
    Vary: 'Origin',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  },
});
export const ok = (body: unknown, status = 200) => json(status, body);
export const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => json(status, { error, ...extra });

/** Wrap a handler: authenticate, map errors, never leak internals. */
export function handler(fn: (req: HttpRequest, p: Principal, ctx: InvocationContext) => Promise<HttpResponseInit>) {
  return async (req: HttpRequest, ctx: InvocationContext): Promise<HttpResponseInit> => {
    try {
      const p = await principalFromRequest(req.headers.get('authorization'));
      return await fn(req, p, ctx);
    } catch (e) {
      if (e instanceof AuthError) return fail(e.status, e.message);
      if (e instanceof GraphError) {
        ctx.warn(`graph ${e.status}: ${e.message}`);
        if (e.status === 412) return fail(409, 'conflict', { detail: 'The record changed since you loaded it. Reload and retry.' });
        if (e.status === 409) return fail(409, 'conflict', { detail: e.message });
        if (e.status === 429 || e.status >= 500) return fail(503, 'retry', { retryAfter: e.retryAfter ?? 30 });
        return fail(502, 'upstream error');
      }
      ctx.error(e);
      return fail(500, 'internal error');
    }
  };
}
