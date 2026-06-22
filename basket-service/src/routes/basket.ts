import type { FastifyInstance } from "fastify";
import { z } from "zod";

import { log } from "../logger.js";
import { session } from "../sainsburys/sessionManager.js";
import { BASKET_URL } from "../sainsburys/session.js";
import { checkApiKey, resolveCreds } from "./_shared.js";

const ItemsSchema = z
  .array(
    z.object({
      name: z.string().min(1),
      category: z.string().optional(),
      url: z.string().optional(),
      quantity: z.string().optional(),
    })
  )
  .min(1, "items must contain at least one entry")
  .max(60, "too many items in one request");

const BuildSchema = z.object({
  userId: z.string().min(1).optional(),
  items: ItemsSchema,
  credentials: z
    .object({ email: z.string().email(), password: z.string().min(1) })
    .partial()
    .optional(),
});

const AddSchema = z.object({
  userId: z.string().min(1).optional(),
  items: ItemsSchema,
  credentials: z
    .object({ email: z.string().email(), password: z.string().min(1) })
    .partial()
    .optional(),
});

export async function basketRoutes(app: FastifyInstance): Promise<void> {
  // ── Bulk build: add the whole list in one go ─────────────────────────────
  app.post("/basket/build", async (request, reply) => {
    if (!checkApiKey(request, reply)) return;
    const parsed = BuildSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ ok: false, error: "invalid request body", details: parsed.error.flatten() });
    }
    const { userId, items, credentials } = parsed.data;
    const creds = await resolveCreds(userId, credentials);
    if (!creds) return reply.code(400).send({ ok: false, error: noCredsMsg });

    log.info(`/basket/build: ${items.length} items`);
    try {
      const { outcome, results } = await session.addItems(creds, items);
      if (outcome === "two_factor") return reply.code(202).send({ ok: false, needsTwoFactor: true, message: twoFactorMsg });
      if (outcome === "failed") return reply.code(401).send({ ok: false, error: loginFailedMsg });

      const matched = results.filter((r) => r.matched).length;
      return reply.code(200).send({
        ok: true,
        summary: { total: results.length, matched, failed: results.length - matched },
        results,
        basketUrl: BASKET_URL,
      });
    } catch (err) {
      log.error("basket build crashed", err);
      return reply.code(500).send({ ok: false, error: "basket build failed unexpectedly" });
    }
  });

  // ── Incremental "as you go": add one or a few items, keep session warm ────
  app.post("/basket/add", async (request, reply) => {
    if (!checkApiKey(request, reply)) return;
    const parsed = AddSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ ok: false, error: "invalid request body", details: parsed.error.flatten() });
    }
    const { userId, items, credentials } = parsed.data;
    const creds = await resolveCreds(userId, credentials);
    if (!creds) return reply.code(400).send({ ok: false, error: noCredsMsg });

    try {
      const { outcome, results } = await session.addItems(creds, items);
      if (outcome === "two_factor") return reply.code(202).send({ ok: false, needsTwoFactor: true, message: twoFactorMsg });
      if (outcome === "failed") return reply.code(401).send({ ok: false, error: loginFailedMsg });

      const matched = results.filter((r) => r.matched).length;
      return reply.code(200).send({
        ok: true,
        summary: { total: results.length, matched, failed: results.length - matched },
        results,
        basketUrl: BASKET_URL,
      });
    } catch (err) {
      log.error("basket add crashed", err);
      return reply.code(500).send({ ok: false, error: "basket add failed unexpectedly" });
    }
  });

  // ── Read the live trolley ─────────────────────────────────────────────────
  app.get("/basket", async (request, reply) => {
    if (!checkApiKey(request, reply)) return;
    const userId = typeof request.query === "object" && request.query
      ? (request.query as { userId?: string }).userId
      : undefined;
    const creds = await resolveCreds(userId);
    if (!creds) return reply.code(400).send({ ok: false, error: noCredsMsg });

    try {
      const { outcome, basket } = await session.getBasket(creds);
      if (outcome === "two_factor") return reply.code(202).send({ ok: false, needsTwoFactor: true, message: twoFactorMsg });
      if (outcome === "failed") return reply.code(401).send({ ok: false, error: loginFailedMsg });
      return reply.code(200).send({ ok: true, basket });
    } catch (err) {
      log.error("basket read crashed", err);
      return reply.code(500).send({ ok: false, error: "basket read failed unexpectedly" });
    }
  });
}

const noCredsMsg =
  "no credentials available — send `credentials` in the body or configure the vault (SAINSBURYS_EMAIL/PASSWORD for dev).";
const twoFactorMsg =
  "Sainsbury's asked for a verification code (2FA / device check). This service can't complete that step automatically — log in once in a normal browser on this device/account to clear it, then retry.";
const loginFailedMsg =
  "Login failed — the email/password was rejected or the login page didn't progress.";
