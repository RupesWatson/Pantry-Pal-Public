import type { FastifyInstance } from "fastify";
import { z } from "zod";

import { session } from "../sainsburys/sessionManager.js";
import { checkApiKey, resolveCreds } from "./_shared.js";

const LoginSchema = z.object({
  userId: z.string().min(1).optional(),
  credentials: z
    .object({ email: z.string().email(), password: z.string().min(1) })
    .partial()
    .optional(),
});

export async function sessionRoutes(app: FastifyInstance): Promise<void> {
  // Warm up / verify the logged-in session ahead of time.
  app.post("/session/login", async (request, reply) => {
    if (!checkApiKey(request, reply)) return;
    const parsed = LoginSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ ok: false, error: "invalid request body" });
    }
    const creds = await resolveCreds(parsed.data.userId, parsed.data.credentials);
    if (!creds) {
      return reply.code(400).send({ ok: false, error: "no credentials available" });
    }
    try {
      const outcome = await session.ensureLoggedIn(creds);
      if (outcome === "two_factor") return reply.code(202).send({ ok: false, needsTwoFactor: true });
      if (outcome === "failed") return reply.code(401).send({ ok: false, error: "login failed" });
      return reply.code(200).send({ ok: true, status: session.status() });
    } catch (err) {
      return reply.code(500).send({ ok: false, error: err instanceof Error ? err.message : "login error" });
    }
  });

  // Cheap status check — does NOT log in.
  app.get("/session/status", async (request, reply) => {
    if (!checkApiKey(request, reply)) return;
    return reply.code(200).send({ ok: true, status: session.status() });
  });
}
