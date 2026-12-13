import { beds, groups } from "./resources";
import { useState } from "react";
import { Link } from "react-router-dom";
import { areas } from "../services/areas";
import { useAction, useRead } from "./hooks";
import { request } from "./client";

export function Notice({ error }) {
  return error ? <p role="alert">{error}</p> : null;
}
export function Home() {
  const { data, error } = useRead("/public/summary");
  return (
    <>
      <h1>Emergency resources</h1>
      <p>
        {data
          ? data.on_duty + " ambulances on duty"
          : "Checking fleet availability…"}
      </p>
      <Notice error={error} />
      <p>
        <Link className="action" to="/public">
          Find nearby care
        </Link>
        <Link className="action" to="/incidents">
          Report an incident
        </Link>
      </p>
    </>
  );
}
function Coordinates() {
  const [point, setPoint] = useState(["", ""]);
  const [error, setError] = useState("");
  return (
    <fieldset>
      <legend>Location</legend>
      <label>
        Use a known area
        <select
          defaultValue=""
          onChange={(e) => {
            const a = areas.find((x) => x.id === e.target.value);
            if (a) setPoint([a.lat, a.lng]);
          }}
        >
          <option value="">Select area</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      {["latitude", "longitude"].map((key, i) => (
        <label key={key}>
          {key}
          <input
            required
            type="number"
            step="any"
            min={i ? -180 : -90}
            max={i ? 180 : 90}
            name={key}
            value={point[i]}
            onChange={(e) =>
              setPoint(point.map((v, j) => (j === i ? e.target.value : v)))
            }
          />
        </label>
      ))}
      <button
        type="button"
        onClick={() => {
          if (!navigator.geolocation)
            return setError("Enter coordinates manually.");
          navigator.geolocation.getCurrentPosition(
            (p) => {
              setPoint([p.coords.latitude, p.coords.longitude]);
              setError("");
            },
            () =>
              setError(
                "Location unavailable. Select an area or enter coordinates.",
              ),
          );
        }}
      >
        Use device location
      </button>
      <Notice error={error} />
    </fieldset>
  );
}
export function Select({ label, name, values, optional = false, initial }) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={initial} required={!optional}>
        {optional && <option value="">None</option>}
        {values.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  );
}
export function Finder() {
  const [path, setPath] = useState("/map");
  const [kind, setKind] = useState("hospitals");
  const { data, error } = useRead(path);
  return (
    <>
      <h1>Find care</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPath(
            "/public/" +
              kind +
              "?" +
              new URLSearchParams(new FormData(e.currentTarget)),
          );
        }}
      >
        <Coordinates />
        <label>
          Resource
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="hospitals">Hospital</option>
            <option value="blood-banks">Blood bank</option>
          </select>
        </label>
        {kind === "hospitals" ? (
          <Select label="Bed" name="bed" values={beds} />
        ) : (
          <Select label="Blood group" name="group" values={groups} />
        )}
        <button>Find nearby</button>
      </form>
      <Notice error={error} />
      {data
        ?.filter(
          (r) =>
            r.name && (path != "/map" || ["hospital", "bank"].includes(r.kind)),
        )
        .map((r) => (
          <article key={r.id}>
            <strong>{r.name}</strong> · {r.availability}{" "}
            {r.distance_km != null && " · " + r.distance_km + " km"}
          </article>
        ))}
      {data?.length === 0 && <p>No matching resources in range.</p>}
    </>
  );
}
const kinds = {
  "Road accident": "trauma",
  "Cardiac emergency": "cardiac",
  "Breathing difficulty": "respiratory",
  Stroke: "neurological",
  Burns: "burns",
  Other: "other",
};
export function Report() {
  const [receipt, setReceipt] = useState(() =>
    JSON.parse(sessionStorage.getItem("sgrid_receipt") || "null"),
  );
  const { busy, run, error } = useAction();
  function save(value) {
    sessionStorage.setItem("sgrid_receipt", JSON.stringify(value));
    setReceipt(value);
  }
  return (
    <>
      <h1>Report an incident</h1>
      {receipt ? (
        <article>
          <h2>Incident #{receipt.id}</h2>
          <p>Status · {receipt.status}</p>
          <p>
            Private tracking token · <code>{receipt.tracking_token}</code>
          </p>
          <button
            disabled={busy}
            onClick={() =>
              run(async () =>
                save({
                  ...receipt,
                  ...(await request(
                    "/incidents/" + receipt.id + "/status",
                    "GET",
                    null,
                    { "X-Report-Token": receipt.tracking_token },
                  )),
                }),
              )
            }
          >
            Check status
          </button>
          <button onClick={() => save(null)}>New report</button>
        </article>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const d = Object.fromEntries(new FormData(e.currentTarget));
            run(async () =>
              save(
                await request("/incidents", "POST", {
                  kind: kinds[d.kind],
                  priority: d.priority,
                  bed: d.bed || null,
                  equipment: d.oxygen ? "oxygen" : null,
                  latitude: Number(d.latitude),
                  longitude: Number(d.longitude),
                }),
              ),
            );
          }}
        >
          <Coordinates />
          <Select
            label="Incident type"
            name="kind"
            values={Object.keys(kinds)}
          />
          <Select
            label="Reported priority"
            name="priority"
            values={["urgent", "minor", "immediate"]}
          />
          <Select label="Bed required" name="bed" optional values={beds} />
          <label>
            <input type="checkbox" name="oxygen" /> Oxygen needed
          </label>
          <button disabled={busy}>Submit report</button>
        </form>
      )}
      <Notice error={error} />
    </>
  );
}
