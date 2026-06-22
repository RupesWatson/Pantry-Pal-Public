import type { CredentialVault } from "./index.js";
import type { Credentials } from "../types.js";
import { config } from "../config.js";

/**
 * Dev / single-user vault. Resolution order:
 *   1. Credentials sent in the request body (if both fields present).
 *   2. SAINSBURYS_EMAIL / SAINSBURYS_PASSWORD from .env.
 *
 * This is fine for one user testing locally. Do not use in multi-user prod —
 * switch VAULT_MODE=secrets and implement SecretsVault.
 */
export class EnvVault implements CredentialVault {
  async getCredentials(
    _userId: string | undefined,
    override?: Partial<Credentials>
  ): Promise<Credentials | null> {
    if (override?.email && override?.password) {
      return { email: override.email, password: override.password };
    }
    const { email, password } = config.sainsburys;
    if (email && password) return { email, password };
    return null;
  }
}
