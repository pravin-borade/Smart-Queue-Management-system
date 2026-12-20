const socket = typeof window.io === "function" ? window.io() : null;
export const $ = (id) => document.getElementById(id);
export const put = (id, value) => ($(id).textContent = value);
export function row(table, values) {
  const tr = $(table).insertRow();
  for (const value of values) tr.insertCell().textContent = value;
  return tr;
}
export async function api(path, body, method = body ? "POST" : "GET") {
  const res = await fetch("/api/" + path, {
    method,
    signal: AbortSignal.timeout(10000),
    ...(body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await res.json();
  if (!res.ok) {
    if ([401, 403].includes(res.status) && path !== "login")
      location.replace("login.html");
    throw new Error(data.error);
  }
  return data;
}
export function submit(id, fn) {
  $(id).onsubmit = async (e) => {
    e.preventDefault();
    const button = $(id).querySelector("button[type=submit]");
    if (button.disabled) return;
    button.disabled = true;
    try {
      await fn();
    } catch (err) {
      alert(err.message);
    } finally {
      button.disabled = false;
    }
  };
}
export function poll(update, delay = 15000, realtime = true) {
  const warning = document.createElement("div");
  warning.style.cssText =
    "position:fixed;bottom:10px;left:10px;background:#991b1b;color:white;padding:10px;z-index:9999";
  warning.hidden = true;
  document.body.append(warning);
  let pending = false;
  let busy = false,
    stopped = false;
  async function refresh() {
    if (stopped) return;
    if (busy) {
      pending = true;
      return;
    }
    busy = true;
    try {
      stopped = (await update()) === false;
      warning.hidden = true;
    } catch (e) {
      warning.textContent = e.message + " • Retrying…";
      warning.hidden = false;
    } finally {
      busy = false;
      if (pending) {
        pending = false;
        queueMicrotask(refresh);
      }
    }
  }
  const timer = setInterval(
    () => (stopped ? clearInterval(timer) : refresh()),
    delay,
  );
  if (realtime && socket) {
    socket.on("queue:changed", refresh);
    socket.on("connect", refresh);
  }
  refresh();
  return refresh;
}
const logout = document.querySelector('.side-nav a[href="index.html"]');
if (logout)
  logout.onclick = async (e) => {
    e.preventDefault();
    try {
      await api("logout", {});
      location.replace("index.html");
    } catch (err) {
      alert(err.message);
    }
  };
