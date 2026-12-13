const base = "/api";
const sessionKey = "sgrid_api_token";
export const token = () => sessionStorage.getItem(sessionKey);
export function setToken(value) {
  if (value) sessionStorage.setItem(sessionKey, value);
  else sessionStorage.removeItem(sessionKey);
  window.dispatchEvent(new Event("sessionchange"));
}
export async function request(path, method = "GET", data, headers = {}) {
  const current = token();
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(current && { Authorization: "Bearer " + current }),
      ...(data && { "Content-Type": "application/json" }),
      ...headers,
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  if (res.ok) return res.status === 204 ? null : res.json();
  const { detail } = await res.json().catch(() => ({}));
  const text = Array.isArray(detail)
    ? detail.map((i) => i.loc.join(".") + " — " + i.msg).join("; ")
    : detail;
  if (
    res.status === 401 &&
    current &&
    token() === current &&
    path != "/auth/login"
  )
    setToken(null);
  const prefix = {
    403: "Access denied",
    409: "Data changed or action unavailable",
    422: "Check these fields",
    429: "Too many requests",
  }[res.status];
  const retry = res.headers.get("Retry-After");
  throw Object.assign(
    new Error(
      [
        prefix,
        text || res.statusText,
        retry && "Retry in " + retry + " seconds",
      ]
        .filter(Boolean)
        .join(". "),
    ),
    { status: res.status },
  );
}
export function subscribeLive(current, refresh) {
  let stopped = false,
    socket,
    timer;
  function connect() {
    const url = new URL(base + "/live", location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    socket = new WebSocket(url, current ? "sehrms.session" : []);
    socket.onopen = () => {
      if (current) socket.send(current);
    };
    socket.onmessage = ({ data }) => {
      const event = JSON.parse(data);
      if (["ready", "refresh"].includes(event.type)) refresh();
    };
    socket.onclose = ({ code }) => {
      if (stopped) return;
      if (code === 1008 && current && token() === current) setToken(null);
      else timer = setTimeout(connect, 1200);
    };
  }
  timer = setTimeout(connect, 0);
  return () => {
    stopped = true;
    clearTimeout(timer);
    if (socket) {
      socket.onopen = null;
      socket.close();
    }
  };
}
