import type { FastifyInstance } from "fastify";
import { z } from "zod";

import { getUsuals, mergeItems, removeUsual } from "../orders.js";
import { checkApiKey } from "./_shared.js";

const MergeSchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string().min(1),
        category: z.string().optional(),
        quantity: z.string().optional(),
        price: z.string().optional(),
      })
    )
    .min(1)
    .max(200),
});

export async function ordersRoutes(app: FastifyInstance): Promise<void> {
  // The saved "usuals" / order history (most-bought first).
  app.get("/orders", async (request, reply) => {
    if (!checkApiKey(request, reply)) return;
    return reply.code(200).send({ ok: true, usuals: getUsuals() });
  });

  // Add a parsed receipt's items into the history.
  app.post("/orders", async (request, reply) => {
    if (!checkApiKey(request, reply)) return;
    const parsed = MergeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ ok: false, error: "invalid items", details: parsed.error.flatten() });
    }
    return reply.code(200).send({ ok: true, usuals: mergeItems(parsed.data.items) });
  });

  // Remove one usual by name.
  app.delete("/orders", async (request, reply) => {
    if (!checkApiKey(request, reply)) return;
    const body = (request.body ?? {}) as { name?: string };
    if (!body.name) return reply.code(400).send({ ok: false, error: "name required" });
    return reply.code(200).send({ ok: true, usuals: removeUsual(body.name) });
  });
}
