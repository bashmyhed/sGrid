import { useEffect, useState } from 'react'
import { Phone, LocateFixed, Navigation, Check } from 'lucide-react'
import { getHospitals } from '../services/api'
import { areas } from '../services/areas'
import { haversine, eta } from '../services/matching'

const checklist = [
  'Your exact location or a nearby landmark',
  'What happened and how many people are hurt',
  'Whether the person is conscious and breathing',
  'A phone number where you can be reached',
]

function Stat({ label, value }) {
  return (
    <div className="rounded-lg bg-brand-50 p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-lg font-semibold text-brand-700">{value}</p>
    </div>
  )
}

export default function Public() {
  const [hospitals, setHospitals] = useState(null)
  const [areaId, setAreaId] = useState(areas[0].id)
  const [origin, setOrigin] = useState({ label: areas[0].name, lat: areas[0].lat, lng: areas[0].lng })
  const [locating, setLocating] = useState(false)
  const [locError, setLocError] = useState('')
  const [onlyFree, setOnlyFree] = useState(true)

  useEffect(() => {
    getHospitals().then(setHospitals)
  }, [])

  function pickArea(id) {
    const a = areas.find((x) => x.id === id)
    setAreaId(id)
    setOrigin({ label: a.name, lat: a.lat, lng: a.lng })
    setLocError('')
  }

  function handleUseLocation() {
    if (!navigator.geolocation) {
      setLocError('Your browser does not support location access. Please choose your area.')
      return
    }
    setLocating(true)
    setLocError('')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setOrigin({ label: 'your location', lat: pos.coords.latitude, lng: pos.coords.longitude })
        setAreaId('')
        setLocating(false)
      },
      () => {
        setLocError('Could not get your location. Allow location access in the browser, or choose your area.')
        setLocating(false)
      }
    )
  }

  if (!hospitals) return <p className="p-8 text-slate-500">Loading...</p>

  const ranked = hospitals
    .map((h) => ({ ...h, distanceKm: haversine(origin.lat, origin.lng, h.lat, h.lng) }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
  const visible = onlyFree ? ranked.filter((h) => h.availableBeds > 0) : ranked

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-bold text-navy-900">Citizen View</h1>
      <p className="mt-1 text-slate-600">Find the nearest hospital with free beds.</p>

      {/* Emergency call */}
      <div className="mt-6 rounded-2xl bg-red-50 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-red-700">In a life-threatening emergency</h2>
            <p className="mt-1 text-sm text-red-700/80">Call the national emergency number first.</p>
          </div>
          <a
            href="tel:112"
            className="flex items-center justify-center gap-2 rounded-full bg-red-600 px-6 py-3 text-lg font-bold text-white shadow hover:bg-red-700"
          >
            <Phone size={22} /> Call 112
          </a>
        </div>
        <div className="mt-5 border-t border-red-100 pt-4">
          <p className="text-sm font-medium text-red-800">Keep this ready when you call:</p>
          <ul className="mt-2 grid gap-1 text-sm text-red-800/90 sm:grid-cols-2">
            {checklist.map((c) => (
              <li key={c} className="flex gap-2">
                <Check size={16} className="mt-0.5 shrink-0" />
                {c}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Location */}
      <div className="mt-8 rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-navy-900">Where are you?</h2>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <button
            onClick={handleUseLocation}
            disabled={locating}
            className="flex items-center justify-center gap-2 rounded-full bg-linear-to-r from-brand-600 to-navy-600 px-5 py-2.5 font-semibold text-white shadow hover:opacity-90 disabled:opacity-60"
          >
            <LocateFixed size={18} />
            {locating ? 'Locating...' : 'Use my location'}
          </button>
          <select
            className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            value={areaId}
            onChange={(e) => pickArea(e.target.value)}
          >
            {areaId === '' && <option value="">Your location</option>}
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        {locError && <p className="mt-3 text-sm text-red-600">{locError}</p>}
      </div>

      {/* Results */}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-navy-900">Nearest hospitals from {origin.label}</h2>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand-600"
            checked={onlyFree}
            onChange={(e) => setOnlyFree(e.target.checked)}
          />
          Only hospitals with free beds
        </label>
      </div>

      {visible.length === 0 ? (
        <p className="mt-6 rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
          No hospital with free beds right now. Please call 112 for help.
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          {visible.map((h, i) => (
            <div
              key={h.id}
              className={`rounded-2xl border bg-white p-5 shadow-sm ${
                i === 0 ? 'border-brand-200 ring-2 ring-brand-100' : 'border-slate-100'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-lg font-semibold text-navy-900">{h.name}</h3>
                  <p className="text-sm text-slate-500">{h.area}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  {i === 0 && (
                    <span className="rounded-full bg-linear-to-r from-brand-600 to-navy-600 px-2.5 py-1 text-xs font-semibold text-white">
                      Nearest
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                      h.availableBeds > 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
                    }`}
                  >
                    {h.availableBeds > 0 ? 'Beds available' : 'Full'}
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="Distance" value={`${h.distanceKm.toFixed(1)} km`} />
                <Stat label="Est. travel" value={`~${eta(h.distanceKm)} min`} />
                <Stat label="Free beds" value={h.availableBeds} />
                <Stat label="ICU free" value={h.icuAvailable} />
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className={`text-sm ${h.oxygen ? 'text-emerald-600' : 'text-red-600'}`}>
                  ● {h.oxygen ? 'Oxygen available' : 'No oxygen'}
                </p>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 rounded-full border border-navy-600 px-4 py-2 text-sm font-semibold text-navy-700 hover:bg-navy-50"
                >
                  <Navigation size={16} /> Directions
                </a>
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="mt-6 text-xs text-slate-400">
        Availability is updated by hospitals and can change quickly. Distances are straight-line estimates and travel
        time assumes a 30 km/h average speed.
      </p>
    </div>
  )
}