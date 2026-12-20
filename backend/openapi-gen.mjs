import { writeFileSync } from "node:fs";
const spec = {
  openapi: "3.0.3",
  info: {
    title: "SmartQ API",
    version: "1.0.0",
    description:
      "Staff login sets a same-origin HttpOnly JWT cookie. Use the login operation here first, then staff endpoints. Queue updates are signalled via Socket.IO queue:changed (no payload).",
  },
  servers: [{ url: "/api" }],
  components: {
    securitySchemes: {
      staffCookie: { type: "apiKey", in: "cookie", name: "smartq" },
    },
    schemas: {
      Error: {
        type: "object",
        properties: { error: { type: "string" } },
        required: ["error"],
      },
    },
  },
  paths: {},
};
const str = (example) => ({ type: "string", example }),
  integer = (example) => ({ type: "integer", example });
const props = (fields, required = Object.keys(fields)) => ({
  type: "object",
  properties: fields,
  required,
});
const credentials = props({
  role: { type: "string", enum: ["admin", "operator"] },
  email: str("admin@example.com"),
  password: { type: "string", format: "password" },
});
const operator = props({
  name: str("Operator One"),
  email: str("operator@example.com"),
  counter: integer(1),
  password: { type: "string", format: "password" },
});
const counter = props(
  {
    name: str("Help Desk"),
    service: str("help-desk"),
    enabled: { type: "boolean", example: true },
  },
  ["name", "service"],
);
const ticket = props({
  customerName: str("Demo Customer"),
  mobile: str("9000000001"),
  pincode: str("411001"),
  service: str("cash-deposit"),
});
const action = props({ number: str("C1-1") });
function add(method, path, summary, role, body, success = 200) {
  const params = [...path.matchAll(/\{([^}]+)\}/g)].map((m) => ({
    name: m[1],
    in: "path",
    required: true,
    schema:
      m[1] === "id" && path.startsWith("/tokens")
        ? { type: "string", format: "uuid" }
        : m[1] === "action"
          ? { type: "string", enum: ["call", "complete", "no-show"] }
          : { type: "integer", minimum: 1 },
  }));
  const response = (description) => ({
    description,
    content: {
      "application/json": {
        schema: { type: "object", additionalProperties: true },
      },
    },
  });
  const entry = {
    summary,
    tags: [role || "Public"],
    parameters: params,
    security: role ? [{ staffCookie: [] }] : [],
    responses: {
      [success]: response("Success"),
      400: response("Invalid input"),
      401: response("Authentication required or invalid"),
      403: response("Access denied"),
      404: response("Not found"),
      409: response("Conflict, refresh or retry"),
      429: response("Rate limited"),
      500: response("Server error"),
    },
  };
  if (body)
    entry.requestBody = {
      required: true,
      content: { "application/json": { schema: body } },
    };
  (spec.paths[path] ??= {})[method] = entry;
  return entry;
}
add("post", "/login", "Log in as staff", null, credentials);
add("post", "/logout", "Revoke current session", null, props({}));
add("get", "/counters", "List enabled counters");
const create = add(
  "post",
  "/tokens",
  "Generate or recover active token",
  null,
  ticket,
  201,
);
create.responses[200] = { description: "Existing token recovered" };
add("get", "/tokens/{id}", "Get private token status and queue position");
add("get", "/display/{counter}", "Get public counter snapshot");
add("get", "/admin/operators", "List staff and presence", "Admin");
add("post", "/admin/operators", "Create operator", "Admin", operator, 201);
add(
  "put",
  "/admin/operators/{id}",
  "Edit operator and revoke existing sessions",
  "Admin",
  props({
    name: str("Operator One"),
    email: str("operator@example.com"),
    counter: integer(1),
  }),
);
add("delete", "/admin/operators/{id}", "Delete operator", "Admin", props({}));
add("get", "/admin/counters", "List all counters", "Admin");
add("post", "/admin/counters", "Add counter", "Admin", counter, 201);
add(
  "put",
  "/admin/counters/{id}",
  "Edit counter name or status, keep service code",
  "Admin",
  { ...counter, required: ["name", "service", "enabled"] },
);
add("get", "/admin/queue/{counter}", "Monitor counter", "Admin");
add(
  "get",
  "/admin/analytics",
  "Get analytics for issue-date cohort",
  "Admin",
).parameters.push({
  name: "days",
  in: "query",
  schema: { type: "integer", enum: [1, 7, 30], default: 7 },
});
add(
  "get",
  "/operator/queue",
  "Get assigned queue and update presence",
  "Operator",
);
add("get", "/operator/history", "Get recent closed tickets", "Operator");
add(
  "post",
  "/operator/{action}",
  "Call first waiting token or close serving token",
  "Operator",
  action,
);
// Concrete response examples and array/object shapes for Swagger.
const counterExample = {
  id: 1,
  name: "Cash Deposit / Withdrawal",
  service: "cash-deposit",
  enabled: true,
};
const ticketExample = {
  number: "C1-1",
  status: "waiting",
  counter: 1,
  service: "cash-deposit",
};
const queueExample = {
  counter: 1,
  current: null,
  waiting: [{ ...ticketExample, name: "S…" }],
};
const staffExample = {
  id: 1,
  name: "Operator One",
  email: "operator@example.com",
  role: "operator",
  counter: 1,
};
function result(method, path, code, example) {
  const response = spec.paths[path][method].responses[code];
  response.content = {
    "application/json": {
      schema: Array.isArray(example)
        ? { type: "array", items: { type: "object" } }
        : { type: "object" },
      example,
    },
  };
}
result("post", "/login", 200, { role: "admin" });
result("post", "/logout", 200, { ok: true });
result("get", "/counters", 200, [
  { id: 1, name: counterExample.name, service: counterExample.service },
]);
result("post", "/tokens", 201, {
  ...ticketExample,
  id: "11111111-2222-4333-8444-555555555555",
  recovered: false,
});
result("post", "/tokens", 200, {
  ...ticketExample,
  id: "11111111-2222-4333-8444-555555555555",
  recovered: true,
});
result("get", "/tokens/{id}", 200, {
  ...ticketExample,
  waiting: queueExample.waiting,
  position: 1,
  minutes: 0,
});
result("get", "/display/{counter}", 200, queueExample);
result("get", "/admin/operators", 200, {
  user: {
    id: 2,
    name: "Admin",
    email: "admin@example.com",
    role: "admin",
    counter: null,
  },
  operators: [{ ...staffExample, online: true }],
});
result("post", "/admin/operators", 201, { id: 1 });
result("put", "/admin/operators/{id}", 200, { ok: true });
result("delete", "/admin/operators/{id}", 200, { ok: true });
result("get", "/admin/counters", 200, [counterExample]);
result("post", "/admin/counters", 201, {
  ...counterExample,
  id: 6,
  nextSeq: 0,
});
result("put", "/admin/counters/{id}", 200, { ...counterExample, nextSeq: 5 });
result("get", "/admin/queue/{counter}", 200, queueExample);
result("get", "/admin/analytics", 200, {
  days: 7,
  from: "2026-12-10T00:00:00.000Z",
  summary: {
    total: 12,
    completed: 8,
    noShow: 1,
    waiting: 2,
    serving: 1,
    averageWaitMinutes: 4.2,
    averageServiceMinutes: 3.5,
  },
  counters: [
    {
      id: 1,
      name: counterExample.name,
      total: 12,
      completed: 8,
      noShow: 1,
      averageWaitMinutes: 4.2,
    },
  ],
  daily: [{ day: "2026-12-17", total: 12 }],
});
result("get", "/operator/queue", 200, { user: staffExample, ...queueExample });
result("get", "/operator/history", 200, [
  {
    ...ticketExample,
    status: "completed",
    finished: "2026-12-17T00:00:00.000Z",
  },
]);
result("post", "/operator/{action}", 200, {
  ...queueExample,
  current: { ...ticketExample, status: "serving" },
  waiting: [],
});
for (const path of Object.values(spec.paths))
  for (const operation of Object.values(path))
    for (const [code, r] of Object.entries(operation.responses))
      if (Number(code) >= 400)
        r.content = {
          "application/json": {
            schema: { $ref: "#/components/schemas/Error" },
          },
        };
writeFileSync(
  new URL("./openapi.json", import.meta.url),
  JSON.stringify(spec, null, 2) + "\n",
);
