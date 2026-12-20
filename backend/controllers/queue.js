import { check, idOf } from "../middleware/errors.js";
import { issue, act, snapshot, stub, number } from "../services/queue.js";
export function queueController(db, notify) {
  return {
    counters: async (req, res) =>
      res.json(
        await db.counter.findMany({
          where: { enabled: true },
          select: { id: true, name: true, service: true },
          orderBy: { id: "asc" },
        }),
      ),
    issue: async (req, res) => {
      const ticket = await issue(db, req.body);
      if (!ticket.recovered) notify();
      res.status(ticket.recovered ? 200 : 201).json(ticket);
    },
    status: async (req, res) => {
      check(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          req.params.id,
        ),
        "Token not found.",
        404,
      );
      const result = await db.$transaction(
        async (tx) => {
          const t = await tx.ticket.findUnique({
            where: { id: req.params.id },
          });
          check(t, "Token not found.", 404);
          const waiting =
            t.status === "waiting"
              ? (await snapshot(tx, t.counterId)).waiting
              : [];
          const position =
            waiting.findIndex((row) => row.number === number(t)) + 1;
          return {
            ...stub(t),
            waiting,
            position,
            minutes: Math.max(0, position - 1) * 5,
          };
        },
        { isolationLevel: "RepeatableRead" },
      );
      res.json(result);
    },
    display: async (req, res) => {
      const id = idOf(req.params.counter);
      check(
        await db.counter.findUnique({ where: { id } }),
        "Counter not found.",
        404,
      );
      const data = await snapshot(db, id);
      res.json({ ...data, waiting: data.waiting.slice(0, 3) });
    },
    monitor: async (req, res) => {
      const id = idOf(req.params.counter);
      check(
        await db.counter.findUnique({ where: { id } }),
        "Counter not found.",
        404,
      );
      res.json(await snapshot(db, id, true));
    },
    operator: async (req, res) => {
      await db.session.updateMany({
        where: { id: req.sid, seenAt: { lt: new Date(Date.now() - 5000) } },
        data: { seenAt: new Date() },
      });
      res.json({
        user: req.user,
        ...(await snapshot(db, req.user.counter, true)),
      });
    },
    history: async (req, res) => {
      const tickets = await db.ticket.findMany({
        where: { counterId: req.user.counter, finishedAt: { not: null } },
        orderBy: { finishedAt: "desc" },
        take: 50,
      });
      res.json(tickets.map((t) => ({ ...stub(t), finished: t.finishedAt })));
    },
    action: async (req, res) => {
      const value = await act(
        db,
        req.user,
        req.sid,
        req.params.action,
        req.body.number,
      );
      notify();
      res.json(value);
    },
  };
}
