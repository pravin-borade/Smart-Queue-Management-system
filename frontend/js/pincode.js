import { $, submit, api } from "./shared.js";
async function loadServices() {
  try {
    const counters = await api("counters");
    $("services").replaceChildren(new Option("Choose service", ""));
    for (const c of counters)
      $("services").add(
        new Option(c.name + " (Counter " + c.id + ")", c.service),
      );
  } catch (err) {
    $("services").replaceChildren(
      new Option("Could not load services — reload page", ""),
    );
    alert(err.message);
  }
}
loadServices();
submit("tokenForm", async () => {
  const ticket = await api("tokens", {
    customerName: $("customerName").value,
    mobile: $("mobile").value,
    pincode: $("pincode").value,
    service: $("services").value,
  });
  localStorage.setItem("myTokenId", ticket.id);
  if (ticket.recovered) alert("Your active token is " + ticket.number + ".");
  location.href = "token-status.html";
});
