// Entra ID access-token validation (NOT CONNECTED — see backend/README.md).
//
// The browser obtains an access token for this API with MSAL (authorization code + PKCE). Every
// request is validated here: signature against the tenant's published keys, issuer, audience,
// tenant, expiry. Roles come from the token's `roles` claim (app roles assigned to groups), and the
// labeling-member mapping is resolved from the object id on the server — nothing the client sends
// about itself is trusted.
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import type { User } from '@/domain/types';
import type { Principal } from './authz';
import { config } from './config';

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function keys() {
  jwks ??= createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${config().tenantId}/discovery/v2.0/keys`));
  return jwks;
}

export class AuthError extends Error {
  constructor(
    message: string,
    public status: 401 | 403 = 401,
  ) {
    super(message);
  }
}

/** Validate the Authorization header and build the principal. Throws AuthError. */
export async function principalFromRequest(authorization: string | null): Promise<Principal> {
  const m = /^Bearer\s+(.+)$/i.exec(authorization ?? '');
  if (!m) throw new AuthError('missing bearer token');
  const c = config();
  let payload: JWTPayload & { oid?: string; tid?: string; name?: string; roles?: string[] };
  try {
    ({ payload } = await jwtVerify(m[1], keys(), {
      issuer: `https://login.microsoftonline.com/${c.tenantId}/v2.0`,
      audience: c.apiAudience,
      algorithms: ['RS256'],
      clockTolerance: 60,
    }));
  } catch {
    throw new AuthError('invalid token');
  }
  if (payload.tid !== c.tenantId || !payload.oid) throw new AuthError('wrong tenant');
  return {
    oid: payload.oid,
    name: payload.name ?? payload.oid,
    roles: Array.isArray(payload.roles) ? payload.roles : [],
    member: c.memberDirectory[payload.oid] as User | undefined,
  };
}
