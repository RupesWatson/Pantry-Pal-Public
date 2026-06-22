import Fastify from "fastify";

import { config } from "./config.js";
import { log } from "./logger.js";
import { basketRoutes } from "./routes/basket.js";
import { sessionRoutes } from "./routes/sessionRoutes.js";
import { ordersRoutes } from "./routes/ordersRoutes.js";

async function main(): Promise<void> {
  const app = Fastify({
    logger: false,
    // Browser automation per request is slow; allow generous timeouts.
    requestTimeout: 5 * 60 * 1000,
    bodyLimit: 1 * 1024 * 1024,
  });

  // CORS so the Pantry Pal web app (a browser origin) can call this service.
  app.addHook("onRequest", async (req, reply) => {
    reply.header("Access-Control-Allow-Origin", config.corsOrigin);
    reply.header("Vary", "Origin");
    reply.header("Access-Control-Allow-Methods", "POST, GET, DELETE, OPTIONS");
    reply.header("Access-Control-Allow-Headers", "content-type, x-api-key");
    reply.header("Access-Control-Max-Age", "86400");
    if (req.method === "OPTIONS") {
      await reply.code(204).send();
    }
  });

  app.get("/health", async () => ({ ok: true, service: "pantry-pal-basket-service" }));

  await app.register(basketRoutes);
  await app.register(sessionRoutes);
  await app.register(ordersRoutes);

  try {
    await app.listen({ port: config.port, host: config.host });
    log.info(`listening on http://${config.host}:${config.port}`);
    log.info(`vault mode: ${config.vaultMode}, headless: ${config.headless}`);
    if (!config.serviceApiKey) {
      log.warn("SERVICE_API_KEY is unset — the endpoint is UNPROTECTED. Set it before exposing this service.");
    }
  } catch (err) {
    log.error("failed to start", err);
    process.exit(1);
  }
}

main();
