import type { CredentialVault } from "./index.js";
import type { Credentials } from "../types.js";

/**
 * Production credential store. STUB — wire this up before going multi-user.
 *
 * The contract: given a `userId`, fetch that user's Sainsbury's credentials
 * from a real secrets manager so they never travel in the request body or sit
 * in a .env file. The request body's `override` should be ignored (or rejected)
 * in this mode.
 *
 * Recommended backends (pick one):
 *   - Fly.io secrets + a per-user encrypted row in Postgres/SQLite.
 *   - Cloudflare KV / Workers Secrets (note: the Playwright runtime still has
 *     to live on Fly/VPS; only the secret fetch goes to KV).
 *   - HashiCorp Vault / AWS Secrets Manager / GCP Secret Manager.
 *
 * Whatever the backend: store credentials encrypted at rest, scope each secret
 * to a single user id, and never log the plaintext.
 */
export class SecretsVault implements CredentialVault {
  async getCredentials(
    userId: string | undefined,
    _override?: Partial<Credentials>
  ): Promise<Credentials | null> {
    // TODO(prod): replace with a real secrets-store lookup keyed by userId.
    //
    //   if (!userId) return null;
    //   const secret = await secretsClient.get(`sainsburys:${userId}`);
    //   if (!secret) return null;
    //   return JSON.parse(decrypt(secret)) as Credentials;
    //
    throw new Error(
      "SecretsVault is not implemented. Set VAULT_MODE=env for single-user dev, " +
        "or implement getCredentials() against your secrets store. " +
        `(requested userId=${userId ?? "<none>"})`
    );
  }
}
