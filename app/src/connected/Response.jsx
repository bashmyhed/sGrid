import { beds } from "./resources";
import { useState, useEffect } from "react";
import { useAction, useRead, useWorkspace } from "./hooks";
import { request } from "./client";
import { Notice, Select } from "./Public";

const next = {
  assigned: "en_route",
  en_route: "on_scene",
  on_scene: "transporting",
  transporting: "at_hospital",
  at_hospital: "handover",
  handover: "resolved",
};
const terminal = ["resolved", "cancelled", "unreachable", "resolved_on_scene"];
function Progress({ row, driver = false }) {
  const { run, error, busy } = useAction();
  const choices = new Set([next[row.status]]);
  if (!row.ambulance_id && row.status === "assigned") {
    choices.clear();
    choices.add("handover");
  }
  if (row.status === "on_scene") {
    choices.add("resolved_on_scene");
    if (!row.hospital_id) choices.delete("transporting");
  }
  if (["en_route", "on_scene"].includes(row.status)) choices.add("unreachable");
  if (!driver && row.status !== "handover") choices.add("cancelled");
  return (
    <>
      {[...choices].filter(Boolean).map((status) => (
        <button
          key={status}
          disabled={busy}
          onClick={() =>
            run(() =>
              request("/incidents/" + row.id + "/status", "PATCH", { status }),
            )
          }
        >
          {status.replaceAll("_", " ")}
        </button>
      ))}
      <Notice error={error} />
    </>
  );
}
function Candidate({ label, rows, name, required }) {
  return (
    <label>
      {label}
      <select aria-label={label} name={name} required={required}>
        <option value="">
          {rows.length ? "Choose resource" : "No matches"}
        </option>
        {rows.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name} · {r.distance_km} km
          </option>
        ))}
      </select>
    </label>
  );
}
function Case({ row }) {
  const path = "/incidents/" + row.id;
  const matches = useRead(row.status === "triaged" ? path + "/matches" : null);
  const { busy, error, run } = useAction();
  return (
    <article>
      <h2>
        Incident #{row.id} · {row.kind}
      </h2>
      <p>
        {row.priority} · {row.status} · Scene {row.latitude}, {row.longitude}
      </p>
      {["reported", "triaged"].includes(row.status) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const d = Object.fromEntries(new FormData(e.currentTarget));
            run(() =>
              request(path + "/triage", "PATCH", {
                priority: d.priority,
                bed: d.bed || null,
                unit_type: d.unit_type || null,
                equipment: d.equipment || null,
              }),
            );
          }}
        >
          <Select
            label="Confirmed priority"
            name="priority"
            values={["minor", "urgent", "immediate"]}
            initial={row.priority}
          />
          <Select
            label="Required bed"
            name="bed"
            optional
            values={beds}
            initial={row.bed || ""}
          />
          <Select
            label="Required unit type"
            name="unit_type"
            optional
            values={["basic", "advanced", "cardiac", "neonatal"]}
            initial={row.unit_type || ""}
          />
          <Select
            label="Equipment"
            name="equipment"
            optional
            values={[
              "oxygen",
              "ventilator",
              "monitor",
              "defibrillator",
              "dialysis",
            ]}
            initial={row.equipment || ""}
          />
          <button disabled={busy}>Confirm triage</button>
        </form>
      )}
      {matches.data && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const d = Object.fromEntries(new FormData(e.currentTarget));
            run(() =>
              request(path + "/assign", "POST", {
                ambulance_id: Number(d.unit) || null,
                hospital_id: Number(d.hospital) || null,
                bank_id: Number(d.bank) || null,
                reason: d.reason,
              }),
            );
          }}
        >
          {row.needs_ambulance ? (
            <Candidate
              label="Ambulance"
              name="unit"
              rows={matches.data.ambulances}
              required
            />
          ) : null}
          <Candidate
            label="Hospital"
            name="hospital"
            rows={matches.data.hospitals}
            required={!!(row.bed || row.equipment)}
          />
          {row.blood_group && (
            <Candidate
              label="Blood bank"
              name="bank"
              rows={matches.data.blood_banks}
              required
            />
          )}
          <label>
            Override reason
            <input name="reason" maxLength={240} />
          </label>
          <button disabled={busy}>Assign resources</button>
        </form>
      )}
      {!terminal.includes(row.status) && <Progress row={row} />}
      <Notice error={error || matches.error} />
    </article>
  );
}
export function Dispatch() {
  const { data, error } = useRead("/incidents");
  return (
    <>
      <h1>Dispatch desk</h1>
      <Notice error={error} />
      {data?.length === 0 && <p>No incidents reported.</p>}
      {data?.map((row) => (
        <Case key={row.id} row={row} />
      ))}
    </>
  );
}
function Gps({ id }) {
  const [sharing, setSharing] = useState(false),
    [message, setMessage] = useState("");
  useEffect(() => {
    if (!sharing) return;
    let active = true;

    const watch = navigator.geolocation.watchPosition(
      async (p) => {
        if (!active) return;
        try {
          await request("/ambulances/" + id + "/location", "PUT", {
            latitude: p.coords.latitude,
            longitude: p.coords.longitude,
            observed_at: new Date(p.timestamp).toISOString(),
          });
          if (active)
            setMessage(
              "Last accepted fix " + new Date(p.timestamp).toLocaleTimeString(),
            );
        } catch (e) {
          if (active) setMessage(e.message);
        }
      },
      (e) => {
        if (active) {
          setMessage(e.message);
          setSharing(false);
        }
      },
    );
    return () => {
      active = false;
      navigator.geolocation.clearWatch(watch);
    };
  }, [id, sharing]);
  return (
    <>
      <button
        onClick={() =>
          navigator.geolocation
            ? setSharing(!sharing)
            : setMessage("Device location unavailable")
        }
      >
        {sharing ? "Stop sharing location" : "Share crew location"}
      </button>
      <p>{message}</p>
    </>
  );
}
export function Driver() {
  const { user } = useWorkspace(),
    units = useRead("/ambulances"),
    cases = useRead("/incidents"),
    { run, busy, error } = useAction();
  const unit = units.data?.find((r) => r.id === user.ambulance_id);
  const row = cases.data?.find(
    (r) => r.ambulance_id === unit?.id && !terminal.includes(r.status),
  );
  return (
    <>
      <h1>Crew dashboard</h1>
      <Notice error={error || units.error || cases.error} />
      {unit && (
        <article>
          <h2>{unit.name}</h2>
          <p>Duty · {unit.status}</p>
          {["idle", "out_of_service"].includes(unit.status) && (
            <button
              disabled={busy}
              onClick={() =>
                run(() =>
                  request("/ambulances/" + unit.id + "/duty", "PUT", {
                    status: unit.status === "idle" ? "out_of_service" : "idle",
                  }),
                )
              }
            >
              {unit.status === "idle"
                ? "Take out of service"
                : "Return to duty"}
            </button>
          )}
        </article>
      )}
      {row && (
        <article>
          <h2>Assignment #{row.id}</h2>
          <p>
            Scene {row.latitude}, {row.longitude} · Destination{" "}
            {row.hospital_id || "pending"} · {row.status}
          </p>
          {row.status !== "handover" && <Gps key={row.id} id={unit.id} />}
          <Progress row={row} driver />
        </article>
      )}
    </>
  );
}
