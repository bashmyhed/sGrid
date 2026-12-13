import { groups } from "./resources";
import { useState } from "react";
import { useRead, useWorkspace, useAction } from "./hooks";
import { request } from "./client";
import { Notice, Select } from "./Public";

function InventoryRow({ row, readOnly, path }) {
  const { run, busy, error } = useAction();
  return (
    <article>
      <h2>
        {row.item} {row.component} {row.expires}
      </h2>
      <p>
        Total {row.total} · Occupied {row.occupied} · Reserved {row.reserved} ·
        Available {row.available}
      </p>
      {!readOnly && (
        <form
          key={row.version}
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            run(() =>
              request(path, "PUT", {
                item: row.item,
                total: Number(d.get("total")),
                occupied: Number(d.get("occupied")),
                component: row.component || null,
                expires: row.expires || null,
                version: row.version,
              }),
            );
          }}
        >
          <label>
            Total
            <input
              name="total"
              type="number"
              min="0"
              defaultValue={row.total}
              required
            />
          </label>
          <label>
            Occupied
            <input
              name="occupied"
              type="number"
              min="0"
              defaultValue={row.occupied}
              required
            />
          </label>
          <button disabled={busy}>Save {row.item}</button>
        </form>
      )}
      <Notice error={error} />
    </article>
  );
}
export function Inventory() {
  const { user } = useWorkspace(),
    path = "/facilities/" + user.facility_id + "/inventory",
    { data, error } = useRead(path);
  return (
    <>
      <h1>Facility inventory</h1>
      <Notice error={error} />
      {data?.map((row) => (
        <InventoryRow
          key={row.id}
          row={row}
          path={path}
          readOnly={user.role === "viewer"}
        />
      ))}
    </>
  );
}
export function Fleet() {
  const { data, error } = useRead("/ambulances");
  return (
    <>
      <h1>Ambulance fleet</h1>
      <Notice error={error} />
      {data?.map((r) => (
        <article key={r.id}>
          <h2>{r.name}</h2>
          <p>
            {r.unit_type} · {r.status} · {r.latitude}, {r.longitude}
          </p>
        </article>
      ))}
    </>
  );
}
export function Requests() {
  const { user } = useWorkspace(),
    list = useRead("/requests"),
    { run, busy, error } = useAction();
  return (
    <>
      <h1>Supply requests</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const d = Object.fromEntries(new FormData(e.currentTarget));
          run(() =>
            request("/requests", "POST", {
              ...d,
              supplier_id: Number(d.supplier_id),
              units: Number(d.units),
            }),
          );
        }}
      >
        <label>
          Supplier facility ID
          <input name="supplier_id" type="number" required min="1" />
        </label>
        <Select name="item" label="Blood group" values={groups} />
        <Select
          name="component"
          label="Component"
          values={["whole", "red_cells", "platelets", "plasma"]}
        />
        <label>
          Units
          <input name="units" type="number" defaultValue="1" min="1" required />
        </label>
        <Select
          label="Urgency"
          name="urgency"
          values={["routine", "urgent", "emergency"]}
        />
        <button disabled={busy}>Request supply</button>
      </form>
      <Notice error={error || list.error} />
      {list.data?.map((r) => {
        const supplier = r.supplier_id === user.facility_id,
          pending = r.status === "pending",
          open = ["approved", "partially_fulfilled"].includes(r.status);
        const actions = supplier
          ? pending
            ? ["approved", "declined"]
            : open
              ? ["fulfilled"]
              : []
          : pending || open
            ? ["cancelled"]
            : [];
        const decide = (status, extra = {}) =>
          run(() =>
            request("/requests/" + r.id, "PATCH", { status, ...extra }),
          );
        return (
          <article key={r.id}>
            <h2>
              Request #{r.id} · {r.item}
            </h2>
            <p>
              Facility {r.requester_id} requested from {r.supplier_id} ·{" "}
              {r.fulfilled_units} of {r.units} delivered · {r.status}
            </p>
            {actions.map((s) => (
              <button key={s} disabled={busy} onClick={() => decide(s)}>
                {s}
              </button>
            ))}
            {supplier && open && r.units - r.fulfilled_units > 1 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  decide("partially_fulfilled", {
                    fulfilled_units: Number(
                      new FormData(e.currentTarget).get("count"),
                    ),
                  });
                }}
              >
                <label>
                  Cumulative delivered
                  <input
                    name="count"
                    type="number"
                    required
                    min={r.fulfilled_units + 1}
                    max={r.units - 1}
                  />
                </label>
                <button disabled={busy}>Record partial delivery</button>
              </form>
            )}
          </article>
        );
      })}
    </>
  );
}
function Series({ title, values }) {
  const entries = Object.entries(values).sort(([a], [b]) => a.localeCompare(b));
  return (
    <section>
      <h2>{title}</h2>
      {entries.length ? (
        entries.map(([label, count]) => (
          <p key={label}>
            {label}
            <meter
              aria-label={label}
              value={count}
              max={Math.max(1, ...Object.values(values))}
            />{" "}
            {count}
          </p>
        ))
      ) : (
        <p>No incidents recorded.</p>
      )}
    </section>
  );
}
export function Analytics() {
  const { data, error } = useRead("/analytics");
  return (
    <>
      <h1>Incident analytics</h1>
      <Notice error={error} />
      {data && (
        <>
          <Series title="Reports by day" values={data.demand_by_day} />
          <Series
            title="Reports by incident type"
            values={data.incidents_by_type}
          />
        </>
      )}
    </>
  );
}
export function Audit() {
  const { data, error } = useRead("/audit");
  return (
    <>
      <h1>Platform audit</h1>
      <Notice error={error} />
      {data?.map((r) => (
        <article key={r.id}>
          <strong>
            {r.action} · {r.entity} #{r.entity_id}
          </strong>
          <p>
            {r.created_at} · {r.actor == null ? "System" : "Actor #" + r.actor}
          </p>
          <details>
            <summary>Changed values</summary>
            <pre>
              {JSON.stringify({ before: r.before, after: r.after }, null, 2)}
            </pre>
          </details>
        </article>
      ))}
    </>
  );
}
export function Inbox() {
  const { data, error } = useRead("/notifications"),
    action = useAction();
  const [saved, setSaved] = useState(false);
  return (
    <>
      <h1>Inbox</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const enabled = new FormData(e.currentTarget).has("email");
          action.run(async () => {
            await request("/notifications/preferences", "PUT", {
              email_enabled: enabled,
            });
            setSaved(true);
          });
        }}
      >
        <label>
          <input
            type="checkbox"
            name="email"
            onChange={() => setSaved(false)}
          />{" "}
          Enable email notifications
        </label>
        <button disabled={action.busy}>Save preference</button>
        {saved && "Saved"}
      </form>
      <Notice error={error || action.error} />
      {data?.length === 0 && <p>No notifications yet.</p>}
      {data?.map((r) => (
        <article key={r.id}>
          <strong>{r.event.replaceAll("_", " ")}</strong>
          <p>
            Record #{r.entity_id} · {r.created_at}
          </p>
          {r.acknowledged_at ? (
            <span>Acknowledged</span>
          ) : (
            <button
              disabled={action.busy}
              onClick={() =>
                action.run(() =>
                  request("/notifications/" + r.id + "/ack", "POST"),
                )
              }
            >
              Acknowledge
            </button>
          )}
        </article>
      ))}
    </>
  );
}
