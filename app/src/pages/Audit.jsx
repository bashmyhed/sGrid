import { useEffect, useState } from 'react'
import { Search, Hospital, Ambulance, Siren, ShieldCheck } from 'lucide-react'
import { getAuditLogs } from '../services/api'

const categories = [
  { key: 'all', label: 'All' },
  { key: 'hospital', label: 'Hospital' },
  { key: 'ambulance', label: 'Ambulance' },
  { key: 'incident', label: 'Incident' },
]

const categoryStyle = {
  hospital: { icon: Hospital, badge: 'bg-brand-100 text-brand-700' },
  ambulance: { icon: Ambulance, badge: 'bg-navy-50 text-navy-700' },
  incident: { icon: Siren, badge: 'bg-red-100 text-red-700' },
}

const formatTime = (iso) =>
  new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

export default function Audit() {
  const [logs, setLogs] = useState(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')

  useEffect(() => {
    getAuditLogs().then(setLogs)
  }, [])

  if (!logs) return <p className="p-8 text-slate-500">Loading...</p>

  const count = (key) => (key === 'all' ? logs.length : logs.filter((l) => l.category === key).length)

  const filtered = [...logs]
    .sort((a, b) => new Date(b.time) - new Date(a.time))
    .filter(
      (l) =>
        (category === 'all' || l.category === category) &&
        `${l.actor} ${l.role} ${l.action} ${l.target} ${l.details}`.toLowerCase().includes(query.toLowerCase())
    )

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
          <ShieldCheck size={24} />
        </div>
        <div>
          <h1 className="text-3xl font-bold text-navy-900">Audit Trail</h1>
          <p className="text-slate-600">A read-only record of every change made in the system</p>
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full max-w-sm">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            className="w-full rounded-lg border border-slate-200 py-2 pl-10 pr-4 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            placeholder="Search by person, action or target"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <button
              key={c.key}
              onClick={() => setCategory(c.key)}
              className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                category === c.key
                  ? 'bg-linear-to-r from-brand-600 to-navy-600 text-white shadow'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {c.label} ({count(c.key)})
            </button>
          ))}
        </div>
      </div>

      <p className="mt-4 text-sm text-slate-500">
        Showing {filtered.length} of {logs.length} entries, newest first
      </p>

      {filtered.length === 0 ? (
        <p className="mt-10 text-center text-slate-500">No entries match your search.</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-2xl border border-slate-100 bg-white shadow-sm">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Time</th>
                <th className="px-4 py-3 font-semibold">Done by</th>
                <th className="px-4 py-3 font-semibold">Action</th>
                <th className="px-4 py-3 font-semibold">Target</th>
                <th className="px-4 py-3 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((l) => {
                const s = categoryStyle[l.category]
                return (
                  <tr key={l.id} className="hover:bg-brand-50/50">
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">{formatTime(l.time)}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-navy-900">{l.actor}</p>
                      <p className="text-xs text-slate-500">{l.role}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${s.badge}`}
                      >
                        <s.icon size={14} />
                        {l.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{l.target}</td>
                    <td className="px-4 py-3 text-slate-600">{l.details}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}