import { useState } from 'react'
import { Siren, MapPin, Hospital, Ambulance, Check, Info } from 'lucide-react'
import { createIncident } from '../services/api'
import { areas } from '../services/areas'
import { eta } from '../services/matching'

const incidentTypes = ['Road accident', 'Cardiac emergency', 'Breathing difficulty', 'Stroke', 'Burns', 'Other']

const severities = [
  { key: 'moderate', label: 'Moderate', active: 'bg-amber-500 text-white' },
  { key: 'high', label: 'High', active: 'bg-orange-500 text-white' },
  { key: 'critical', label: 'Critical', active: 'bg-red-600 text-white' },
]

const fieldClass =
  'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100'

function MatchCard({ icon: Icon, heading, title, subtitle, distanceKm, note }) {
  return (
    <div className="rounded-2xl border border-brand-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">{heading}</p>
      <div className="mt-3 flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-linear-to-br from-brand-600 to-navy-600 text-white">
          <Icon size={26} />
        </div>
        <div>
          <h3 className="text-lg font-semibold text-navy-900">{title}</h3>
          <p className="text-sm text-slate-500">{subtitle}</p>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-brand-50 p-3">
          <p className="text-sm text-slate-500">Distance</p>
          <p className="text-lg font-semibold text-brand-700">{distanceKm.toFixed(1)} km</p>
        </div>
        <div className="rounded-lg bg-brand-50 p-3">
          <p className="text-sm text-slate-500">Est. arrival</p>
          <p className="text-lg font-semibold text-brand-700">~{eta(distanceKm)} min</p>
        </div>
      </div>
      <p className="mt-3 text-sm text-slate-600">{note}</p>
    </div>
  )
}

function Warning({ children }) {
  return (
    <div className="flex gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
      <Info size={20} className="mt-0.5 shrink-0" />
      <p>{children}</p>
    </div>
  )
}

export default function Incidents() {
  const [form, setForm] = useState({
    type: incidentTypes[0],
    severity: 'high',
    areaId: areas[0].id,
    needsIcu: false,
    needsOxygen: false,
  })
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [dispatched, setDispatched] = useState(false)

  const update = (field, value) => setForm((f) => ({ ...f, [field]: value }))

  async function handleSubmit(e) {
    e.preventDefault()
    const area = areas.find((a) => a.id === form.areaId)
    setLoading(true)
    setDispatched(false)
    const data = await createIncident({ ...form, area: area.name, lat: area.lat, lng: area.lng })
    setResult({ ...data, input: { ...form, area: area.name } })
    setLoading(false)
  }

  const { hospital, ambulance } = result || {}

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold text-navy-900">Report Incident</h1>
      <p className="mt-1 text-slate-600">Report an emergency and get the best hospital and ambulance match.</p>

      <div className="mt-8 grid gap-8 lg:grid-cols-5">
        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-2xl border border-slate-100 bg-white p-6 shadow-sm lg:col-span-2"
        >
          <div>
            <label className="text-sm font-medium text-slate-700">Incident type</label>
            <select className={fieldClass} value={form.type} onChange={(e) => update('type', e.target.value)}>
              {incidentTypes.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </div>

          <div>
            <span className="text-sm font-medium text-slate-700">Severity</span>
            <div className="mt-1 flex gap-2">
              {severities.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => update('severity', s.key)}
                  className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    form.severity === s.key ? s.active : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-slate-700">Location</label>
            <select className={fieldClass} value={form.areaId} onChange={(e) => update('areaId', e.target.value)}>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 accent-brand-600"
                checked={form.needsIcu}
                onChange={(e) => update('needsIcu', e.target.checked)}
              />
              Patient needs an ICU bed
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 accent-brand-600"
                checked={form.needsOxygen}
                onChange={(e) => update('needsOxygen', e.target.checked)}
              />
              Patient needs oxygen support
            </label>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-linear-to-r from-brand-600 to-navy-600 px-6 py-3 font-semibold text-white shadow hover:opacity-90 disabled:opacity-60"
          >
            <Siren size={20} />
            {loading ? 'Matching...' : 'Find Best Match'}
          </button>
        </form>

        <div className="lg:col-span-3">
          {!result ? (
            <div className="flex h-full min-h-64 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 p-8 text-center text-slate-500">
              <MapPin size={36} className="text-brand-500" />
              <p className="mt-3 font-medium text-slate-700">No incident reported yet</p>
              <p className="mt-1 text-sm">Fill the form and press "Find Best Match".</p>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-slate-500">
                Incident #{String(result.id).slice(-5)} ·{' '}
                <span className="font-medium capitalize text-navy-900">{result.input.severity}</span> ·{' '}
                {result.input.type} · {result.input.area}
              </p>

              {hospital ? (
                <MatchCard
                  icon={Hospital}
                  heading="Recommended hospital"
                  title={hospital.name}
                  subtitle={hospital.area}
                  distanceKm={hospital.distanceKm}
                  note={`Beds free: ${hospital.availableBeds} · ICU: ${hospital.icuAvailable} · ${
                    hospital.oxygen ? 'Oxygen available' : 'No oxygen'
                  }`}
                />
              ) : (
                <Warning>
                  No hospital matches these requirements right now. Try removing the ICU or oxygen requirement.
                </Warning>
              )}

              {ambulance ? (
                <MatchCard
                  icon={Ambulance}
                  heading="Recommended ambulance"
                  title={ambulance.code}
                  subtitle={ambulance.type === 'ALS' ? 'Advanced Life Support' : 'Basic Life Support'}
                  distanceKm={ambulance.distanceKm}
                  note={`Currently at ${ambulance.area}`}
                />
              ) : (
                <Warning>No ambulance is available right now.</Warning>
              )}

              {result.otherHospitals?.length > 0 && (
                <p className="text-sm text-slate-500">
                  Other hospitals:{' '}
                  {result.otherHospitals.map((h) => `${h.name} (${h.distanceKm.toFixed(1)} km)`).join(' · ')}
                </p>
              )}
              {result.otherAmbulances?.length > 0 && (
                <p className="text-sm text-slate-500">
                  Other ambulances:{' '}
                  {result.otherAmbulances.map((a) => `${a.code} (${a.distanceKm.toFixed(1)} km)`).join(' · ')}
                </p>
              )}

              {hospital && ambulance &&
                (dispatched ? (
                  <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 p-4 text-emerald-800">
                    <Check size={22} className="shrink-0" />
                    <p className="text-sm font-medium">
                      Dispatched: {ambulance.code} to {hospital.name}
                    </p>
                  </div>
                ) : (
                  <button
                    onClick={() => setDispatched(true)}
                    className="w-full rounded-full bg-red-600 px-6 py-3 font-semibold text-white shadow hover:bg-red-700"
                  >
                    Confirm Dispatch
                  </button>
                ))}

              <p className="text-xs text-slate-400">
                Hospital: free beds (and ICU / oxygen if needed), nearest by Haversine distance. Ambulance: free
                units only, Critical cases prefer ALS. ETA assumes a 30 km/h average speed.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}