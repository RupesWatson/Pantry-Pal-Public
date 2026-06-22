import type { FastifyReply, FastifyRequest } from "fastify";

import { config } from "../config.js";
import { getVault } from "../vault/index.js";
import { log } from "../logger.js";
import type { Credentials } from "../types.js";

/** Returns true if the request is authorised; otherwise sends 401 and returns false. */
export function checkApiKey(request: FastifyRequest, reply: FastifyReply): boolean {
  if (!config.serviceApiKey) return true;
  if (request.headers["x-api-key"] !== config.serviceApiKey) {
    reply.code(401).send({ ok: false, error: "invalid or missing x-api-key" });
    return false;
  }
  return true;
}

/** Resolve credentials via the vault (body creds are an optional fallback). */
export async function resolveCreds(
  userId?: string,
  override?: Partial<Credentials>
): Promise<Credentials | null> {
  return getVault()
    .getCredentials(userId, override)
    .catch((err) => {
      log.error("vault error", err);
      return null;
    });
}
