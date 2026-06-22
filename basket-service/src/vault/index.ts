import type { Credentials } from "../types.js";
import { config } from "../config.js";
import { EnvVault } from "./envVault.js";
import { SecretsVault } from "./secretsVault.js";

/**
 * A credential vault resolves the Sainsbury's login for a given user. The
 * caller may pass credentials in the request body, but the long-term path is
 * to NOT send plaintext creds over the wire and instead have the vault fetch
 * them from a secrets store keyed by a user id.
 */
export interface CredentialVault {
  /**
   * @param userId  Opaque caller-supplied id (single-user dev mode ignores it).
   * @param override Credentials supplied in the request body, if any.
   * @returns Resolved credentials, or null if none are available.
   */
  getCredentials(
    userId: string | undefined,
    override?: Partial<Credentials>
  ): Promise<Credentials | null>;
}

let cached: CredentialVault | null = null;

export function getVault(): CredentialVault {
  if (cached) return cached;
  cached = config.vaultMode === "secrets" ? new SecretsVault() : new EnvVault();
  return cached;
}
