import { $, put, row, api, poll, submit } from "./shared.js";
let monitored,
  previous = "";
function edit(op = {}) {
  $("operatorForm").reset();
  put("modalTitle", op.id ? "Edit Operator" : "Add New Operator");
  $("opId").value = op.id || "";
  $("opName").value = op.name || "";
  $("opEmail").value = op.email || "";
  $("opCounter").value = op.counter || "";
  $("passGroup").hidden = !!op.id;
  $("opPass").required = !op.id;
  $("operatorModal").style.display = "block";
}
$("openModalBtn").onclick = () => edit();
$("closeModal").onclick = () => ($("operatorModal").style.display = "none");
$("closeMonitor").onclick = () => {
  monitored = null;
  $("monitorModal").style.display = "none";
};
submit("operatorForm", async () => {
  const id = $("opId").value;
  await api(
    "admin/operators" + (id ? "/" + id : ""),
    {
      name: $("opName").value,
      email: $("opEmail").value,
      counter: Number($("opCounter").value),
      password: $("opPass").value,
    },
    id ? "PUT" : "POST",
  );
  $("operatorForm").reset();
  $("closeModal").click();
  refresh();
});
function render(operators) {
  put("staff-table-body", "");
  if (!operators.length)
    row("staff-table-body", [
      "Add an operator to start serving customers.",
    ]).cells[0].colSpan = 4;
  for (const op of operators) {
    const tr = row("staff-table-body", [
      op.counter,
      op.name,
      op.online ? "● online" : "● offline",
    ]);
    tr.cells[2].style.color = op.online ? "#15803d" : "#64748b";
    const actions = tr.insertCell();
    function button(label, bg, handler) {
      const b = document.createElement("button");
      b.textContent = label;
      b.style.cssText =
        "cursor:pointer;border:none;padding:5px 9px;margin:3px;border-radius:4px;background:" +
        bg;
      b.onclick = handler;
      actions.append(b);
    }
    button("👁 Monitor", "#e0f2fe", () => {
      monitored = op.id;
      refresh();
    });
    button("✏ Edit", "#f1f5f9", () => edit(op));
    button("🗑 Delete", "#fee2e2", async () => {
      if (!confirm("Delete " + op.name + " and revoke their access?")) return;
      try {
        await api("admin/operators/" + op.id, {}, "DELETE");
        refresh();
      } catch (e) {
        alert(e.message);
      }
    });
  }
}
const refresh = poll(async () => {
  const { operators, user } = await api("admin/operators");
  put("display-admin-name", user.name);
  if (JSON.stringify(operators) !== previous) {
    render(operators);
    previous = JSON.stringify(operators);
  }
  await renderExtras();
  if (!monitored) return;
  const op = operators.find((o) => o.id === monitored);
  if (!op) {
    $("closeMonitor").click();
    return;
  }
  const data = await api("admin/queue/" + op.counter);
  if (monitored !== op.id) return;
  put("monitor-operator-name", op.name + " (Counter " + op.counter + ")");
  put("monitor-current-token", data.current?.number || "--");
  put("monitor-current-service", data.current?.service || "Idle");
  put("monitor-table-body", "");
  for (const t of data.waiting)
    row("monitor-table-body", [t.number, t.name, t.service]);
  if (!data.waiting.length)
    row("monitor-table-body", ["Queue empty"]).cells[0].colSpan = 3;
  $("monitorModal").style.display = "block";
});

let oldCounters = "";
function clearCounter() {
  $("counterForm").reset();
  $("counterId").value = "";
  $("counterService").readOnly = false;
}
$("resetCounter").onclick = clearCounter;
submit("counterForm", async () => {
  const id = $("counterId").value;
  await api(
    "admin/counters" + (id ? "/" + id : ""),
    {
      name: $("counterName").value,
      service: $("counterService").value,
      enabled: $("counterEnabled").checked,
    },
    id ? "PUT" : "POST",
  );
  clearCounter();
  refresh();
});
$("analyticsDays").onchange = refresh;
async function renderExtras() {
  const [counters, stats] = await Promise.all([
    api("admin/counters"),
    api("admin/analytics?days=" + $("analyticsDays").value),
  ]);
  if (JSON.stringify(counters) !== oldCounters) {
    put("counterRows", "");
    for (const c of counters) {
      const tr = row("counterRows", [
        c.id,
        c.name + " (" + c.service + ")",
        c.enabled ? "Enabled" : "Disabled",
      ]);
      const b = document.createElement("button");
      b.textContent = "Edit";
      b.onclick = () => {
        $("counterId").value = c.id;
        $("counterName").value = c.name;
        $("counterService").value = c.service;
        $("counterService").readOnly = true;
        $("counterEnabled").checked = c.enabled;
        $("counterName").focus();
      };
      tr.insertCell().append(b);
    }
    oldCounters = JSON.stringify(counters);
  }
  put("metrics", "");
  for (const [label, value] of [
    ["Tokens issued", stats.summary.total],
    ["Completed", stats.summary.completed],
    ["No show", stats.summary.noShow],
    ["Waiting", stats.summary.waiting],
    ["Serving", stats.summary.serving],
    ["Avg wait (min)", stats.summary.averageWaitMinutes.toFixed(1)],
    ["Avg service (min)", stats.summary.averageServiceMinutes.toFixed(1)],
  ]) {
    const div = document.createElement("div"),
      strong = document.createElement("strong");
    div.textContent = label;
    strong.textContent = value;
    div.append(strong);
    $("metrics").append(div);
  }
  put("analyticsRows", "");
  for (const c of stats.counters)
    row("analyticsRows", [
      c.id + " · " + c.name,
      c.total,
      c.completed,
      c.noShow,
      c.averageWaitMinutes.toFixed(1),
    ]);
  put("dailyVolume", "");
  const max = Math.max(1, ...stats.daily.map((r) => r.total));
  for (const d of stats.daily) {
    const line = document.createElement("div");
    line.className = "volume-row";
    const label = document.createElement("span");
    label.textContent = d.day;
    const bar = document.createElement("div");
    bar.className = "volume-bar";
    bar.style.width = (100 * d.total) / max + "%";
    const value = document.createElement("span");
    value.textContent = d.total;
    line.append(label, bar, value);
    $("dailyVolume").append(line);
  }
  if (!stats.daily.length) put("dailyVolume", "No tokens in this period.");
}
