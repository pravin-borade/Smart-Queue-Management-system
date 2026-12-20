import { check, field } from "../middleware/errors.js";
import { transaction, lockCounter, lockStaff } from "./locks.js";
const active = ["waiting", "serving"];
export const number = (t) => "C" + t.counterId + "-" + t.seq;
export const stub = (t) => ({
  number: number(t),
  status: t.status.replace("_", "-"),
  counter: t.counterId,
  service: t.service,
});
export async function snapshot(db, counter, staff = false) {
  const rows = await db.ticket.findMany({
    where: { counterId: counter, status: { in: active } },
    orderBy: { seq: "asc" },
  });
  const current = rows.find((t) => t.status === "serving");
  return {
    counter,
    current: current ? stub(current) : null,
    waiting: rows
      .filter((t) => t.status === "waiting")
      .map((t) => ({
        ...stub(t),
        name: staff ? t.name : Array.from(t.name || "?")[0] + "…",
      })),
  };
}
export async function issue(db, body) {
  const name = field(body.customerName, 3),
    service = field(body.service, 1, 80);
  const { mobile, pincode } = body;
  check(
    typeof mobile === "string" &&
      /^\d{10}$/.test(mobile) &&
      typeof pincode === "string" &&
      /^\d{6}$/.test(pincode),
    "Check mobile and office pincode.",
  );
  return transaction(db, async (tx) => {
    // Serialize recovery across all counters for the same customer.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify([mobile, name])},0))`;
    const existing = await tx.ticket.findFirst({
      where: { mobile, name, status: { in: active } },
    });
    if (existing)
      return { ...stub(existing), id: existing.id, recovered: true };
    const candidate = await tx.counter.findUnique({ where: { service } });
    check(candidate, "Unknown service.");
    const counter = await lockCounter(tx, candidate.id);
    check(
      counter.enabled && counter.service === service,
      "Service unavailable.",
      409,
    );
    const seq = (
      await tx.counter.update({
        where: { id: counter.id },
        data: { nextSeq: { increment: 1 } },
      })
    ).nextSeq;
    const ticket = await tx.ticket.create({
      data: { counterId: counter.id, seq, service, name, mobile, pincode },
    });
    return { ...stub(ticket), id: ticket.id, recovered: false };
  });
}
export async function act(db, user, sid, action, expected) {
  check(
    ["call", "complete", "no-show"].includes(action),
    "Unknown action.",
    404,
  );
  return transaction(db, async (tx) => {
    // Staff lock serializes assignment changes with queue actions.
    const staff = await lockStaff(tx, user.id);
    const session = await tx.session.findUnique({ where: { id: sid } });
    check(
      staff.role === "operator" &&
        session?.staffId === staff.id &&
        session.expiresAt > new Date(),
      "Session changed. Log in again.",
      401,
    );
    const counter = await lockCounter(tx, staff.counterId);
    check(counter.enabled, "Counter is disabled.", 409);
    const current = await tx.ticket.findFirst({
      where: { counterId: counter.id, status: "serving" },
    });
    if (action === "call") {
      check(!current, "Finish the current token first.", 409);
      const first = await tx.ticket.findFirst({
        where: { counterId: counter.id, status: "waiting" },
        orderBy: { seq: "asc" },
      });
      check(
        first && number(first) === expected,
        "Queue changed or empty. Refresh and retry.",
        409,
      );
      await tx.ticket.update({
        where: { id: first.id },
        data: { status: "serving", calledAt: new Date() },
      });
    } else {
      check(
        current && number(current) === expected,
        "Current token changed.",
        409,
      );
      await tx.ticket.update({
        where: { id: current.id },
        data: {
          status: action === "complete" ? "completed" : "no_show",
          finishedAt: new Date(),
          name: null,
          mobile: null,
          pincode: null,
        },
      });
    }
    return snapshot(tx, counter.id, true);
  });
}
