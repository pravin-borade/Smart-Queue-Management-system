import { $, submit, api } from "./shared.js";
if (new URLSearchParams(location.search).get("role") === "operator")
  $("role").value = "operator";
submit("loginForm", async () => {
  const user = await api("login", {
    email: $("email").value,
    password: $("password").value,
    role: $("role").value,
  });
  location.replace(user.role + "-dashboard.html");
});
