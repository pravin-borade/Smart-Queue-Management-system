import { $, put, row, api, poll } from "./shared.js";
let state,
  busy = false,
  version = 0;
const buttons = ["btn-call-next", "btn-complete", "btn-noshow"];
function controls() {
  buttons.forEach(
    (id, i) =>
      ($(id).disabled =
        busy ||
        (i === 0
          ? !!state?.current || !state?.waiting.length
          : !state?.current)),
  );
}
controls();
const refresh = poll(async () => {
  const stamp = version;
  const history = location.hash === "#history";
  const data = await api("operator/queue");
  const list = history ? await api("operator/history") : data.waiting;
  if (stamp !== version || busy) return;
  state = data;
  put("operator-name", data.user.name);
  put("counter-number", data.counter);
  put("operator-status", "● Online");
  put("current-token", data.current?.number || "--");
  put("current-service", data.current?.service || "--");
  document.querySelector(".waiting-list h3").textContent = history
    ? "Counter history • Last 50"
    : "Waiting List";
  document
    .querySelectorAll(".side-nav a")
    .forEach((a, i) => a.classList.toggle("active", i === Number(history)));
  document.querySelectorAll(".waiting-list th")[1].textContent = history
    ? "Closed at"
    : "Customer";
  put("waiting-table-body", "");
  for (const t of list)
    row("waiting-table-body", [
      t.number,
      history ? new Date(t.finished).toLocaleString() : t.name,
      t.service,
      t.status,
    ]);
  if (!list.length)
    row("waiting-table-body", [
      history ? "No history" : "No customers waiting",
    ]).cells[0].colSpan = 4;
  controls();
});
window.onhashchange = refresh;
buttons.forEach(
  (id, i) =>
    ($(id).onclick = async () => {
      const action = ["call", "complete", "no-show"][i];
      const number = (i ? state.current : state.waiting[0]).number;
      if (
        i &&
        !confirm(
          "Mark " + number + " as " + (i === 1 ? "completed" : "no show") + "?",
        )
      )
        return;
      busy = true;
      version++;
      controls();
      try {
        state = await api("operator/" + action, { number });
      } catch (err) {
        alert(err.message);
      } finally {
        busy = false;
        version++;
        controls();
        refresh();
      }
    }),
);
