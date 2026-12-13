import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { MapPin, CheckCircle2, Clock, Check, AlertCircle } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { getAmbulances, updateAmbulanceStatus } from '../services/api'

const statusOptions = [
  {
    key: 'available',
    label: 'Available',
    desc: 'Ready to take a new incident',
    icon: CheckCircle2,
    active: 'border-emerald-500 bg-emerald-50 text-emerald-800',
  },
  {
    key: 'busy',
    label: 'Busy',
    desc: 'On a trip or not ready',
    icon: Clock,
    active: 'border-amber-500 bg-amber-50 text-amber-800',
  },
]

export default function AmbulanceDashboard() {
  const { user } = useAuth()
  const [ambulance, setAmbulance] = useState(null)
  const [notFound, setNotFound] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState(null)

  useEffect(() => {
    getAmbulances().then((list) => {
      // Ambulance er id ta logged in user theke ashe, page theke na
      const mine = list.find((a) => a.id === user.ambulanceId)
      if (!mine) setNotFound(true)
      else setAmbulance(mine)
    })
  }, [user.ambulanceId])

  if (notFound) return <p className="p-8 text-slate-600">No ambulance is linked to this account.</p>
  if (!ambulance) return <p className="p-8 text-slate-500">Loading...</p>

  async function handleChange(status) {
    if (status === ambulance.status || saving) return
    setSaving(true)
    setMessage(null)
    try {
      const updated = await updateAmbulanceStatus(user.ambulanceId, status, user)
      setAmbulance(updated)
      setMessage({
        type: 'success',
        text: `Status set to ${status}. The control room and Ambulances page now show it.`,
      })
    } catch (err) {
      setMessage({ type: 'error', text: err.message })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-sm font-medium text-brand-700">Ambulance Operator</p>
      <h1 className="text-3xl font-bold text-navy-900">{ambulance.code}</h1>
      <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
        <span>{ambulance.type === 'ALS' ? 'Advanced Life Support' : 'Basic Life Support'}</span>
        <span className="flex items-center gap-1">
          <MapPin size={16} className="text-brand-600" />
          {ambulance.area}
        </span>
      </p>

      <h2 className="mt-8 text-lg font-semibold text-navy-900">Your current status</h2>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {statusOptions.map((o) => {
          const isCurrent = ambulance.status === o.key
          return (
            <button
              key={o.key}
              type="button"
              disabled={saving}
              onClick={() => handleChange(o.key)}
              className={`flex items-center gap-4 rounded-2xl border-2 p-5 text-left transition disabled:opacity-60 ${
                isCurrent ? o.active : 'border-slate-100 bg-white text-slate-700 hover:border-brand-200 hover:shadow-md'
              }`}
            >
              <o.icon size={32} />
              <div>
                <p className="text-lg font-semibold">{o.label}</p>
                <p className="text-sm opacity-80">{isCurrent ? 'Current status' : o.desc}</p>
              </div>
            </button>
          )
        })}
      </div>

      {message && (
        <p
          className={`mt-5 flex items-center gap-2 rounded-lg px-4 py-3 text-sm ${
            message.type === 'success' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'
          }`}
        >
          {message.type === 'success' ? <Check size={18} className="shrink-0" /> : <AlertCircle size={18} className="shrink-0" />}
          {message.text}
        </p>
      )}

      <p className="mt-8 text-sm text-slate-500">
        See the whole fleet:{' '}
        <Link to="/ambulances" className="font-semibold text-brand-700 hover:underline">
          Ambulances
        </Link>
      </p>
    </div>
  )
}