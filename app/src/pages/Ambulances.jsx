import { useEffect, useState } from 'react'
import { Ambulance, MapPin, Search } from 'lucide-react'
import { getAmbulances } from '../services/api'

const filters = [
  { key: 'all', label: 'All' },
  { key: 'available', label: 'Available' },
  { key: 'busy', label: 'Busy' },
]

const statusStyle = {
  available: 'bg-emerald-100 text-emerald-700',
  busy: 'bg-amber-100 text-amber-700',
}

export default function Ambulances() {
  const [ambulances, setAmbulances] = useState(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')

  useEffect(() => {
    getAmbulances().then(setAmbulances)
  }, [])

  if (!ambulances) return <p className="p-8 text-slate-500">Loading...</p>

  const count = (key) =>
    key === 'all' ? ambulances.length : ambulances.filter((a) => a.status === key).length

  const filtered = ambulances.filter(
    (a) =>
      (status === 'all' || a.status === status) &&
      `${a.code} ${a.area}`.toLowerCase().includes(query.toLowerCase())
  )

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold text-navy-900">Ambulances</h1>
      <p className="mt-1 text-slate-600">Live availability of the ambulance fleet</p>

      <div className="mt-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full max-w-sm">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            className="w-full rounded-lg border border-slate-200 py-2 pl-10 pr-4 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            placeholder="Search by code or area"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="flex gap-2">
          {filters.map((f) => (
            <button
              key={f.key}
              onClick={() => setStatus(f.key)}
              className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                status === f.key
                  ? 'bg-linear-to-r from-brand-600 to-navy-600 text-white shadow'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {f.label} ({count(f.key)})
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="mt-10 text-center text-slate-500">No ambulances match your search.</p>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((a) => (
            <div key={a.id} className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                    <Ambulance size={24} />
                  </div>
                  <div>
                    <h3 className="font-semibold text-navy-900">{a.code}</h3>
                    <p className="text-sm text-slate-500">
                      {a.type === 'ALS' ? 'Advanced Life Support' : 'Basic Life Support'}
                    </p>
                  </div>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusStyle[a.status]}`}>
                  {a.status}
                </span>
              </div>

              <p className="mt-4 flex items-center gap-2 text-sm text-slate-600">
                <MapPin size={16} className="text-brand-600" />
                {a.area}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}