import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { PrismaClient } from "@prisma/client";
import { io as connect } from "socket.io-client";
import { createRuntime } from "../backend/server.js";
import { hashPassword } from "../backend/services/auth.js";
import jwt from "jsonwebtoken";

test(
  "HTTP + PostgreSQL + Socket.IO integration",
  { timeout: 60000 },
  async (t) => {
    // Explicit test database only. No destructive reset of user data.
    const url = process.env.TEST_DATABASE_URL;
    if (!url)
      throw new Error(
        "Set TEST_DATABASE_URL to a freshly migrated, disposable test database.",
      );
    assert.notEqual(
      url,
      process.env.DATABASE_URL,
      "Use a separate test database.",
    );
    const db = new PrismaClient({ datasourceUrl: url });
    const config = {
      secret: "test-only-secret-at-least-32-characters",
      secure: false,
      trustProxy: 0,
    };
    const { server, io } = createRuntime(db, config);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = "http://127.0.0.1:" + server.address().port;
    const socket = connect(base, { transports: ["websocket"] });
    t.after(async () => {
      socket.close();
      await new Promise((r) => io.close(r));
      await db.$disconnect();
    });
    await once(socket, "connect");
    assert.equal(await db.ticket.count(), 0, "Use a fresh test database");
    assert.equal(await db.staff.count(), 0, "Use a fresh test database");
    const password = "test-password-123";
    const admin = { email: "admin@example.org", password, role: "admin" };
    const op = {
      email: "operator@example.org",
      password,
      role: "operator",
      name: "Staff One",
      counter: 1,
    };
    await db.staff.create({
      data: {
        email: admin.email,
        name: "Admin",
        role: "admin",
        passwordHash: await hashPassword(password),
      },
    });
    function client() {
      let cookie = "";
      const request = async (
        path,
        body,
        status = 200,
        method = body ? "POST" : "GET",
        extra = {},
      ) => {
        const r = await fetch(base + "/api/" + path, {
          method,
          headers: { cookie, "Content-Type": "application/json", ...extra },
          body: JSON.stringify(body),
        });
        if (r.headers.has("set-cookie"))
          cookie = r.headers.get("set-cookie").split(";")[0];
        const data = await r.json();
        if (status === null) return { status: r.status, data };
        assert.equal(r.status, status, path + " " + JSON.stringify(data));
        return data;
      };
      request.cookie = () => cookie;
      return request;
    }
    const a = client(),
      o = client(),
      other = client(),
      p = client();
    let opId, first, extra;
    const input = {
      customerName: "Sam Test",
      mobile: "9000000001",
      pincode: "411001",
      service: "cash-deposit",
    };
    await t.test("auth, JWT, role, CSRF, docs", async () => {
      await p("admin/operators", undefined, 401);
      await a("login", { ...admin, role: "operator" }, 401);
      await a("login", admin);
      const token = a.cookie().split("=")[1];
      assert.equal(jwt.verify(token, config.secret).role, "admin");
      await p("admin/operators", undefined, 401, "GET", {
        cookie: "smartq=" + token.slice(0, -4) + "xxxx",
      });
      await a("admin/counters", { name: "x", service: "xx" }, 403, "POST", {
        origin: "https://evil.invalid",
      });
      opId = (await a("admin/operators", op, 201)).id;
      await a("admin/operators", op, 409);
      await o("login", op);
      const second = {
        ...op,
        email: "operator2@example.org",
        name: "Staff Two",
      };
      await a("admin/operators", second, 201);
      await other("login", second);
      await o("admin/operators", undefined, 403);
      await a("operator/queue", undefined, 403);
      assert.equal((await fetch(base + "/docs/")).status, 200);
      assert.equal((await fetch(base + "/health")).status, 200);
    });
    await t.test(
      "dynamic counters, atomic concurrent issue, socket event and recovery",
      async () => {
        extra = await a(
          "admin/counters",
          { name: "Extra Desk", service: "extra-desk", enabled: true },
          201,
        );
        assert.ok((await p("counters")).some((c) => c.id === extra.id));
        const event = once(socket, "queue:changed");
        first = await p("tokens", input, 201);
        assert.deepEqual(await event, []);
        const recovered = await Promise.all(
          Array.from({ length: 6 }, () => p("tokens", input)),
        );
        assert.ok(recovered.every((r) => r.id === first.id));
        const tickets = await Promise.all(
          Array.from({ length: 12 }, (_, i) =>
            p("tokens", { ...input, mobile: String(9100000000 + i) }, 201),
          ),
        );
        assert.equal(new Set(tickets.map((t) => t.number)).size, 12);
        const raceInput = { ...input, mobile: "9200000000" };
        const races = await Promise.all([
          p("tokens", raceInput, null),
          p("tokens", { ...raceInput, service: "extra-desk" }, null),
        ]);
        assert.deepEqual(races.map((r) => r.status).sort(), [200, 201]);
        assert.equal(races[0].data.id, races[1].data.id);
        await p("tokens", { ...input, mobile: "invalid" }, 400);
        assert.equal((await p("display/1")).waiting.length, 3);
        assert.ok(!JSON.stringify(await p("display/1")).includes("Sam Test"));
        await a(
          "admin/counters/1",
          { name: "New name", service: "cash-deposit", enabled: false },
          409,
          "PUT",
        );
      },
    );
    await t.test(
      "FIFO, safe simultaneous actions, privacy and analytics",
      async () => {
        await o("operator/call", { number: "C2-1" }, 409);
        const responses = await Promise.all([
          o("operator/call", { number: first.number }, null),
          other("operator/call", { number: first.number }, null),
        ]);
        assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
        assert.equal((await p("tokens/" + first.id)).status, "serving");
        await o("operator/complete", { number: first.number });
        assert.equal((await p("tokens/" + first.id)).status, "completed");
        assert.equal(
          (await db.ticket.findUnique({ where: { id: first.id } })).mobile,
          null,
        );
        const next = (await o("operator/queue")).waiting[0].number;
        await o("operator/call", { number: next });
        await o("operator/no-show", { number: next });
        assert.equal((await o("operator/history"))[0].status, "no-show");
        const stats = await a("admin/analytics?days=7");
        assert.equal(stats.summary.completed, 1);
        assert.equal(stats.summary.noShow, 1);
        assert.equal(stats.summary.total, 14);
      },
    );
    await t.test(
      "reassignment, deletion, disable and logout revoke JWT",
      async () => {
        await a("admin/operators/" + opId, { ...op, counter: 2 }, 200, "PUT");
        await o("operator/queue", undefined, 401);
        await o("login", op);
        assert.equal((await o("operator/queue")).counter, 2);
        await a("admin/operators/" + opId, {}, 200, "DELETE");
        await o("operator/queue", undefined, 401);
        const unused = await a(
          "admin/counters",
          { name: "Unused", service: "unused" },
          201,
        );
        await a(
          "admin/counters/" + unused.id,
          { name: "Unused renamed", service: "unused", enabled: false },
          200,
          "PUT",
        );
        assert.ok(!(await p("counters")).some((c) => c.id === unused.id));
        await p("tokens", { ...input, service: "unused" }, 409);
        await a("logout", {});
        await a("admin/operators", undefined, 401);
      },
    );
  },
);
