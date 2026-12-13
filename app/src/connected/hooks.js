import { createContext, useContext, useEffect, useState } from "react";
import { request } from "./client";
export const Workspace = createContext(null);
export const useWorkspace = () => useContext(Workspace);
export function useRead(path) {
  const { revision } = useWorkspace();
  const [result, setResult] = useState({});
  useEffect(() => {
    let active = true;
    if (path)
      request(path).then(
        (data) => {
          if (active) setResult({ path, data });
        },
        (e) => {
          if (active) setResult({ path, error: e.message });
        },
      );
    return () => {
      active = false;
    };
  }, [path, revision]);
  return result.path === path ? result : {};
}
export function useAction() {
  const { refresh } = useWorkspace();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(action) {
    setBusy(true);
    setError("");
    try {
      await action();
      refresh();
    } catch (e) {
      setError(e.message);
      if (e.status === 409) refresh();
    } finally {
      setBusy(false);
    }
  }
  return { run, error, busy };
}
