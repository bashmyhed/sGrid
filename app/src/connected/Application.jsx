import { signIn, loadIdentity } from "./identity";
import { useEffect, useReducer, useState, useSyncExternalStore } from "react";
import { Routes, Route, Link, NavLink, Navigate } from "react-router-dom";
import Logo from "../components/Logo";
import { request, setToken, subscribeLive, token } from "./client";
import { Workspace, useAction } from "./hooks";
import { Home, Finder, Report } from "./Public";
import { Dispatch, Driver } from "./Response";
import {
  Inventory,
  Requests,
  Analytics,
  Audit,
  Inbox,
  Fleet,
} from "./Operations";
import "./workspace.css";

const pages = [
  ["/", "Home", Home],
  ["/public", "Find care", Finder],
  ["/incidents", "Report incident", Report],
  ["/dispatch", "Dispatch", Dispatch, ["dispatcher", "admin"]],
  [
    "/ambulances",
    "Fleet",
    Fleet,
    ["dispatcher", "admin", "driver", "hospital", "viewer"],
  ],
  ["/manage/ambulance", "Crew", Driver, ["driver"]],
  ["/manage/hospital", "Inventory", Inventory, ["hospital", "bank", "viewer"]],
  ["/requests", "Supply requests", Requests, ["hospital", "bank"]],
  [
    "/analytics",
    "Analytics",
    Analytics,
    ["dispatcher", "admin", "hospital", "bank", "driver", "viewer"],
  ],
  ["/audit", "Audit", Audit, ["admin"]],
  [
    "/notifications",
    "Inbox",
    Inbox,
    ["admin", "dispatcher", "hospital", "bank", "driver", "viewer", "citizen"],
  ],
];
const home = {
  admin: "/audit",
  dispatcher: "/dispatch",
  driver: "/manage/ambulance",
  hospital: "/manage/hospital",
  bank: "/requests",
  viewer: "/manage/hospital",
  citizen: "/public",
};
function Login({ user }) {
  const { run, busy, error } = useAction();
  if (user) return <Navigate replace to={home[user.role] || "/"} />;
  return (
    <>
      <h1>Staff and citizen sign in</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.currentTarget));
          run(async () => setToken(await signIn(data)));
        }}
      >
        <label>
          Email
          <input name="email" type="email" required />
        </label>
        <label>
          Password
          <input type="password" name="password" required />
        </label>
        <button disabled={busy}>Sign in</button>
      </form>
      <p role="alert">{error}</p>
    </>
  );
}
const sessionEvents = (fn) => {
  window.addEventListener("sessionchange", fn);
  return () => window.removeEventListener("sessionchange", fn);
};
export default function Application() {
  const current = useSyncExternalStore(sessionEvents, token);
  const [identity, setIdentity] = useState({});
  const [revision, refresh] = useReducer((x) => x + 1, 0);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    if (current)
      loadIdentity().then(
        (user) => {
          if (active) setIdentity({ current, user });
        },
        (e) => {
          if (active) setIdentity({ current, error: e.message });
        },
      );
    return () => {
      active = false;
    };
  }, [current]);
  useEffect(() => subscribeLive(current, refresh), [current]);
  if (current && identity.current !== current) return <p>Checking session…</p>;
  if (current && identity.error)
    return (
      <p>
        {identity.error}{" "}
        <button onClick={() => location.reload()}>Retry</button>{" "}
        <button onClick={() => setToken(null)}>Clear session</button>
      </p>
    );
  const user = current ? identity.user : null;
  const permitted = pages.filter(
    ([, , , roles]) => !roles || roles.includes(user?.role),
  );
  return (
    <Workspace.Provider value={{ user, revision, refresh }}>
      <div className="workspace">
        <header>
          <Link to="/">
            <Logo className="brand-logo" /> SanjeevaniGrid
          </Link>
          <span>{user?.email}</span>
          {user ? (
            <button
              onClick={async () => {
                try {
                  await request("/auth/logout", "POST");
                  setToken(null);
                } catch (e) {
                  setError(e.message);
                }
              }}
            >
              Sign out
            </button>
          ) : (
            <Link to="/login">Sign in</Link>
          )}
        </header>
        <nav>
          {permitted.map(([path, label]) => (
            <NavLink end key={path} to={path}>
              {label}
            </NavLink>
          ))}
        </nav>
        <main key={current || "public"}>
          {error && <p role="alert">{error}</p>}
          <Routes>
            {pages.map(([path, , Page, roles]) => (
              <Route
                key={path}
                path={path}
                element={
                  !roles || roles.includes(user?.role) ? (
                    <Page />
                  ) : user ? (
                    <p>Access denied.</p>
                  ) : (
                    <Navigate replace to="/login" />
                  )
                }
              />
            ))}
            <Route
              path="/hospitals"
              element={<Navigate replace to="/public" />}
            />
            <Route path="/login" element={<Login user={user} />} />
            <Route path="*" element={<p>Page not found.</p>} />
          </Routes>
        </main>
      </div>
    </Workspace.Provider>
  );
}
