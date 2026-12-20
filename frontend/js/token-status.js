import { $, put, row, api, poll } from "./shared.js";
const id = localStorage.getItem("myTokenId");
if (!id || !/^[a-f0-9-]{36}$/.test(id)) location.replace("pincode.html");
else
  poll(async () => {
    const t = await api("tokens/" + id);
    put("my-token-display", t.number);
    put("view-counter", t.counter);
    put("banner-counter", "Counter " + t.counter);
    if (t.status !== "waiting") {
      $("status-card").style.display = $("queue-list-card").style.display =
        "none";
      const banner = $("serving-banner");
      banner.style.display = "block";
      if (t.status === "serving") return;
      banner.style.background = "#475569";
      banner.querySelector("h2").textContent =
        t.number + (t.status === "completed" ? " • Completed" : " • No show");
      banner.querySelector("p").textContent =
        t.status === "completed"
          ? "Thank you for visiting."
          : "Please generate another token if you still need service.";
      banner.querySelector("p:last-child").remove();
      return false;
    }
    put(
      "est-wait-time",
      t.position === 1 ? "You are next!" : "~ " + t.minutes + " Minutes",
    );
    put("status-table-body", "");
    t.waiting.forEach((entry, i) => {
      const me = entry.number === t.number;
      const tr = row("status-table-body", [
        entry.number,
        me ? "You" : entry.name,
        i + 1,
      ]);
      if (me) tr.className = "highlight-me";
    });
  });
