import express from "express";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { apiRoutes } from "./routes/api.js";
import { errorHandler } from "./middleware/errors.js";
const spec = JSON.parse(
  readFileSync(new URL("./openapi.json", import.meta.url), "utf8"),
);
export function createApp(db, config, notify = () => {}) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy || false);
  // Original pages contain inline styling and optional Translate scripts.
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      strictTransportSecurity: config.secure ? undefined : false,
    }),
  );
  app.get("/health", async (req, res) => {
    await db.$queryRaw`SELECT 1`;
    res.json({ ok: true });
  });
  app.get("/openapi.json", (req, res) => res.json(spec));
  app.use("/docs", swaggerUi.serve, swaggerUi.setup(spec));
  app.use("/api", apiRoutes(db, config, notify));
  app.use(
    express.static(fileURLToPath(new URL("../frontend/", import.meta.url))),
  );
  app.use(errorHandler);
  return app;
}
