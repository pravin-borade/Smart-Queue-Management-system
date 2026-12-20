import { check, field, idOf } from "../middleware/errors.js";
import { emailOf, hashPassword, staffView } from "../services/auth.js";
import { transaction, lockStaff, lockCounter } from "../services/locks.js";
export function adminController(db, notify) {
  const details = (body) => ({
    name: field(body.name),
    email: emailOf(body.email),
    counterId: idOf(body.counter),
  });
  const counterDetails = (body) => {
    const name = field(body.name),
      service = field(body.service, 2, 80).toLowerCase();
    check(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(service),
      "Service code must be lowercase words separated by hyphens.",
    );
    return { name, service };
  };
  async function enabled(tx, id) {
    check((await lockCounter(tx, id)).enabled, "Counter is disabled.", 409);
  }
  return {
    list: async (req, res) => {
      const ops = await db.staff.findMany({
        where: { role: "operator" },
        include: {
          sessions: {
            where: {
              seenAt: { gt: new Date(Date.now() - 25000) },
              expiresAt: { gt: new Date() },
            },
            select: { id: true },
            take: 1,
          },
        },
        orderBy: [{ counterId: "asc" }, { name: "asc" }],
      });
      res.json({
        user: req.user,
        operators: ops.map((o) => ({
          ...staffView(o),
          online: o.sessions.length > 0,
        })),
      });
    },
    create: async (req, res) => {
      const data = details(req.body),
        passwordHash = await hashPassword(req.body.password);
      const op = await transaction(db, async (tx) => {
        await enabled(tx, data.counterId);
        return tx.staff.create({
          data: { ...data, passwordHash, role: "operator" },
        });
      });
      notify();
      res.status(201).json({ id: op.id });
    },
    update: async (req, res) => {
      const id = idOf(req.params.id),
        data = details(req.body);
      await transaction(db, async (tx) => {
        const old = await lockStaff(tx, id);
        check(old.role === "operator", "Operator not found.", 404);
        await enabled(tx, data.counterId);
        await tx.staff.update({ where: { id }, data });
        await tx.session.deleteMany({ where: { staffId: id } });
      });
      notify();
      res.json({ ok: true });
    },
    remove: async (req, res) => {
      const id = idOf(req.params.id);
      await transaction(db, async (tx) => {
        check(
          (await lockStaff(tx, id)).role === "operator",
          "Operator not found.",
          404,
        );
        await tx.staff.delete({ where: { id } });
      });
      notify();
      res.json({ ok: true });
    },
    counters: async (req, res) =>
      res.json(
        await db.counter.findMany({
          orderBy: { id: "asc" },
          select: { id: true, name: true, service: true, enabled: true },
        }),
      ),
    createCounter: async (req, res) => {
      const c = await db.counter.create({
        data: {
          ...counterDetails(req.body),
          enabled: req.body.enabled !== false,
        },
      });
      notify();
      res.status(201).json(c);
    },
    updateCounter: async (req, res) => {
      const id = idOf(req.params.id),
        data = counterDetails(req.body);
      check(
        typeof req.body.enabled === "boolean",
        "Provide enabled as a boolean.",
      );
      const c = await transaction(db, async (tx) => {
        const old = await lockCounter(tx, id);
        check(
          old.service === data.service,
          "Service code cannot change. Rename the label or add a new counter.",
        );
        if (!req.body.enabled) {
          check(
            !(await tx.ticket.count({
              where: { counterId: id, status: { in: ["waiting", "serving"] } },
            })),
            "Finish all active tickets before disabling.",
            409,
          );
          check(
            !(await tx.staff.count({ where: { counterId: id } })),
            "Reassign operators before disabling.",
            409,
          );
        }
        return tx.counter.update({
          where: { id },
          data: { name: data.name, enabled: req.body.enabled },
        });
      });
      notify();
      res.json(c);
    },
    analytics: async (req, res) => {
      const days = Number(req.query.days || 7);
      check([1, 7, 30].includes(days), "Choose 1, 7 or 30 days.");
      const from = new Date(Date.now() - days * 86400000);
      const [summary] = await db.$queryRaw`SELECT count(*)::int AS total,
        count(*) FILTER (WHERE status='completed')::int AS completed,
        count(*) FILTER (WHERE status='no_show')::int AS "noShow",
        count(*) FILTER (WHERE status='waiting')::int AS waiting,
        count(*) FILTER (WHERE status='serving')::int AS serving,
        COALESCE(avg(EXTRACT(EPOCH FROM ("calledAt"-"createdAt"))/60),0)::float8 AS "averageWaitMinutes",
        COALESCE(avg(EXTRACT(EPOCH FROM ("finishedAt"-"calledAt"))/60) FILTER (WHERE status='completed'),0)::float8 AS "averageServiceMinutes"
        FROM "Ticket" WHERE "createdAt">=${from}`;
      const counters =
        await db.$queryRaw`SELECT c.id,c.name,count(t.id)::int AS total,
        count(t.id) FILTER (WHERE t.status='completed')::int AS completed,
        count(t.id) FILTER (WHERE t.status='no_show')::int AS "noShow",
        COALESCE(avg(EXTRACT(EPOCH FROM (t."calledAt"-t."createdAt"))/60),0)::float8 AS "averageWaitMinutes"
        FROM "Counter" c LEFT JOIN "Ticket" t ON t."counterId"=c.id AND t."createdAt">=${from}
        GROUP BY c.id,c.name ORDER BY c.id`;
      const daily =
        await db.$queryRaw`SELECT to_char("createdAt",'YYYY-MM-DD') AS day,count(*)::int AS total FROM "Ticket" WHERE "createdAt">=${from} GROUP BY day ORDER BY day`;
      res.json({ days, from, summary, counters, daily });
    },
  };
}
