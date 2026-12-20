import express from "express";
import { rateLimit } from "express-rate-limit";
import { check } from "../middleware/errors.js";
import { authService, requireRole } from "../services/auth.js";
import { queueController } from "../controllers/queue.js";
import { adminController } from "../controllers/admin.js";
export function apiRoutes(db, config, notify) {
  const api = express.Router({ caseSensitive: true, strict: true });
  api.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!["GET", "HEAD"].includes(req.method)) {
      check(req.is("application/json"), "Send JSON.", 415);
      check(
        !req.headers.origin ||
          (URL.canParse(req.headers.origin) &&
            new URL(req.headers.origin).host === req.headers.host),
        "Invalid origin.",
        403,
      );
    }
    next();
  });
  api.use(express.json({ limit: "8kb" }));
  api.use((req, res, next) => {
    if (!["GET", "HEAD"].includes(req.method))
      check(
        req.body && typeof req.body === "object" && !Array.isArray(req.body),
        "Provide a JSON object.",
      );
    next();
  });
  const limit = (max) =>
    rateLimit({
      windowMs: 60000,
      limit: max,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      message: { error: "Too many requests. Retry in one minute." },
    });
  api.use(limit(600));
  const auth = authService(db, config),
    q = queueController(db, notify),
    a = adminController(db, notify);
  api.use(async (req, res, next) => {
    await auth.identify(req);
    next();
  });
  api.post("/login", limit(15), auth.login);
  api.post("/logout", auth.logout);
  api.get("/counters", q.counters);
  api.post(
    "/tokens",
    limit(120),
    async (req, res, next) => {
      check(req.body && typeof req.body === "object", "Provide JSON object.");
      next();
    },
    q.issue,
  );
  api.get("/tokens/:id", q.status);
  api.get("/display/:counter", q.display);
  api.use("/admin", requireRole("admin"));
  api.get("/admin/operators", a.list);
  api.post("/admin/operators", a.create);
  api.put("/admin/operators/:id", a.update);
  api.delete("/admin/operators/:id", a.remove);
  api.get("/admin/counters", a.counters);
  api.post("/admin/counters", a.createCounter);
  api.put("/admin/counters/:id", a.updateCounter);
  api.get("/admin/analytics", a.analytics);
  api.get("/admin/queue/:counter", q.monitor);
  api.use("/operator", requireRole("operator"));
  api.get("/operator/queue", q.operator);
  api.get("/operator/history", q.history);
  api.post("/operator/:action", q.action);
  api.use((req, res) => res.status(404).json({ error: "Unknown endpoint." }));
  return api;
}
