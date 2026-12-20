import { $, put, api, poll } from "./shared.js";
const clock = () =>
  put(
    "clock",
    new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
  );
clock();
setInterval(clock, 1000);
let index = 0;
poll(
  async () => {
    const counters = await api("counters");
    if (!counters.length) {
      put("disp-counter", "No active counters");
      put("disp-token", "--");
      put("disp-service", "Counter idle");
      put("disp-queue-list", "");
      return;
    }
    index = index % counters.length;
    const counter = counters[index].id;
    const { waiting, current } = await api("display/" + counter);
    const area = $("display-area");
    area.classList.remove("fade-in");
    void area.offsetWidth;
    area.classList.add("fade-in");
    put("disp-counter", "Counter " + counter);
    put("disp-token", current?.number || "--");
    put("disp-service", current?.service || "Counter Idle");
    put("disp-queue-list", waiting.length ? "" : "No customers waiting");
    for (const ticket of waiting) {
      const item = document.createElement("div");
      item.className = "queue-item";
      for (const [key, value] of [
        ["token", ticket.number],
        ["name", ticket.name],
      ]) {
        const span = document.createElement("span");
        span.className = "q-" + key;
        span.textContent = value;
        item.append(span);
      }
      $("disp-queue-list").append(item);
    }
    $("timer-bar").animate([{ width: "0%" }, { width: "100%" }], 5000);
    index++;
  },
  5000,
  false,
);
