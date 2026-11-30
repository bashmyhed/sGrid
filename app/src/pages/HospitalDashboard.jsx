import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BedDouble, HeartPulse, Wind, Minus, Plus, Save, Check, AlertCircle } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { getHospitals, updateHospital } from '../services/api'

// Input e khali string thakte pare, tai alada kore number banai
const parse = (v) => (v === '' ? NaN : Number(v))
const toForm = (h) => ({
  availableBeds: String(h.availableBeds),
  icuAvailable: String(h.icuAvailable),
  oxygen: h.oxygen,
})

function Stepper({ icon: Icon, label, hint, value, onChange, max }) {
  const num = Number(value) || 0
  const btn =
    'flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50'

  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
          <Icon size={24} />
        </div>
        <div>
          <p className="font-semibold text-navy-900">{label}</p>
          <p className="text-sm text-slate-500">{hint}</p>
        </div>
      </div>

      <div className="mt-5 flex items-center justify-center gap-3">
        <button type="button" className={btn} aria-label={`Decrease ${label}`} onClick={() => onChange(String(Math.max(0, num - 1)))}>
          <Minus size={18} />
        </button>
        <input
          type="number"
          min="0"
          max={max}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-24 rounded-lg border border-slate-200 py-2 text-center text-2xl font-bold text-navy-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
        <button type="button" className={btn} aria-label={`Increase ${label}`} onClick={() => onChange(String(Math.min(max ?? Infinity, num + 1)))}>
          <Plus size={18} />
        </button>
      </div>
    </div>
  )
}

export default function HospitalDashboard() {
  const { user } = useAuth()
  const [hospital, setHospital] = useState(null)
  const [notFound, setNotFound] = useState(false)
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState(null)

  useEffect(() => {
    getHospitals().then((list) => {
      // Hospital er id ta logged in user theke ashe, form theke na
      const mine = list.find((h) => h.id === user.hospitalId)
      if (!mine) {
        setNotFound(true)
        return
      }
      setHospital(mine)
      setForm(toForm(mine))
    })
  }, [user.hospitalId])

  if (notFound) return <p className="p-8 text-slate-600">No hospital is linked to this account.</p>
  if (!hospital || !form) return <p className="p-8 text-slate-500">Loading...</p>

  const changed =
    parse(form.availableBeds) !== hospital.availableBeds ||
    parse(form.icuAvailable) !== hospital.icuAvailable ||
    form.oxygen !== hospital.oxygen

  async function handleSave(e) {
    e.preventDefault()
    setSaving(true)
    setMessage(null)
    try {
      const updated = await updateHospital(
        user.hospitalId,
        {
          availableBeds: parse(form.availableBeds),
          icuAvailable: parse(form.icuAvailable),
          oxygen: form.oxygen,
        },
        user
      )
      setHospital(updated)
      setForm(toForm(updated))
      setMessage({ type: 'success', text: 'Saved. Citizen View and Hospitals now show the new numbers.' })
    } catch (err) {
      setMessage({ type: 'error', text: err.message })
    } finally {
      setSaving(false)
    }
  }

  const inUse = hospital.totalBeds - hospital.availableBeds

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-sm font-medium text-brand-700">Hospital Admin</p>
      <h1 className="text-3xl font-bold text-navy-900">{hospital.name}</h1>
      <p className="mt-1 text-slate-600">
        {hospital.area} · {hospital.totalBeds} beds in total · {inUse} in use right now
      </p>

      <form onSubmit={handleSave} className="mt-8 space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <Stepper
            icon={BedDouble}
            label="Available beds"
            hint={`Out of ${hospital.totalBeds} total`}
            value={form.availableBeds}
            max={hospital.totalBeds}
            onChange={(v) => setForm((f) => ({ ...f, availableBeds: v }))}
          />
          <Stepper
            icon={HeartPulse}
            label="ICU beds available"
            hint="Free ICU beds right now"
            value={form.icuAvailable}
            onChange={(v) => setForm((f) => ({ ...f, icuAvailable: v }))}
          />
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <Wind size={24} />
            </div>
            <div>
              <p className="font-semibold text-navy-900">Oxygen support</p>
              <p className="text-sm text-slate-500">{form.oxygen ? 'Available' : 'Not available'}</p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={form.oxygen}
            aria-label="Oxygen support"
            onClick={() => setForm((f) => ({ ...f, oxygen: !f.oxygen }))}
            className={`relative h-7 w-12 rounded-full transition ${form.oxygen ? 'bg-brand-600' : 'bg-slate-300'}`}
          >
            <span
              className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${
                form.oxygen ? 'translate-x-5' : ''
              }`}
            />
          </button>
        </div>

        {message && (
          <p
            className={`flex items-center gap-2 rounded-lg px-4 py-3 text-sm ${
              message.type === 'success' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'
            }`}
          >
            {message.type === 'success' ? <Check size={18} className="shrink-0" /> : <AlertCircle size={18} className="shrink-0" />}
            {message.text}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={!changed || saving}
            className="flex items-center gap-2 rounded-full bg-linear-to-r from-brand-600 to-navy-600 px-7 py-3 font-semibold text-white shadow hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Save size={20} />
            {saving ? 'Saving...' : 'Save changes'}
          </button>
          {changed && (
            <button
              type="button"
              onClick={() => {
                setForm(toForm(hospital))
                setMessage(null)
              }}
              className="text-sm font-medium text-slate-500 hover:text-slate-800"
            >
              Reset
            </button>
          )}
        </div>
      </form>

      <p className="mt-8 text-sm text-slate-500">
        See how citizens see it:{' '}
        <Link to="/public" className="font-semibold text-brand-700 hover:underline">
          Citizen View
        </Link>{' '}
        ·{' '}
        <Link to="/hospitals" className="font-semibold text-brand-700 hover:underline">
          Hospitals
        </Link>
      </p>
    </div>
  )
}