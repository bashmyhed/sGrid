import { useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { LogIn, Stethoscope, Ambulance, Headset, AlertCircle, Eye, EyeOff } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { roleHome } from '../services/roles'

const DEMO_PASSWORD = 'demo123'

// Prottek hospital er admin account (mockData.js er demoUsers er shathe mile)
const hospitalAdmins = [
  { hospital: 'City General Hospital', email: 'hospital@sgrid.demo' },
  { hospital: 'Lifeline Care Centre', email: 'lifeline@sgrid.demo' },
  { hospital: 'Sunrise Medical Institute', email: 'sunrise@sgrid.demo' },
  { hospital: 'Metro Trauma Hospital', email: 'metro@sgrid.demo' },
]

const otherAccounts = [
  { label: 'Ambulance Operator', desc: 'Update ambulance status', icon: Ambulance, email: 'ambulance@sgrid.demo' },
  { label: 'Control Room', desc: 'Dispatch, audit and analytics', icon: Headset, email: 'dispatcher@sgrid.demo' },
]

const fieldClass =
  'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100'

const demoCard =
  'flex w-full items-center gap-4 rounded-2xl border border-slate-100 bg-white p-4 text-left shadow-sm transition hover:border-brand-200 hover:shadow-md'

function IconBox({ icon: Icon }) {
  return (
    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
      <Icon size={24} />
    </div>
  )
}

export default function Login() {
  const { user, login } = useAuth()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [adminEmail, setAdminEmail] = useState(hospitalAdmins[0].email)

  // Already logged in thakle, ager page e (na hole nijer home e) pathai
  if (user) return <Navigate to={location.state?.from || roleHome[user.role]} replace />

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await login(email, password)
    } catch (err) {
      setError(err.message)
      setLoading(false)
    }
  }

  function fillDemo(demoEmail) {
    setEmail(demoEmail)
    setPassword(DEMO_PASSWORD)
    setError('')
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-12">
      <div className="grid gap-8 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
          <h1 className="text-center text-2xl font-bold text-navy-900">Staff login</h1>
          <p className="mt-1 text-center text-sm text-slate-600">
            For Hospital Admins, Ambulance Operators &amp; The Control Room.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="text-sm font-medium text-slate-700">Email</label>
              <input
                type="email"
                required
                placeholder="example@gmail.com"
                autoComplete="email"
                className={fieldClass}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div>
              <label className="text-sm font-medium text-slate-700">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  className={`${fieldClass} pr-11`}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 mt-0.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
            </div>

            {error && (
              <p className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertCircle size={16} className="shrink-0" />
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-linear-to-r from-brand-600 to-navy-600 px-6 py-3 font-semibold text-white shadow hover:opacity-90 disabled:opacity-60"
            >
              <LogIn size={20} />
              {loading ? 'Signing in...' : 'Login'}
            </button>
          </form>

          <p className="mt-5 text-sm text-slate-500">
            Are you a citizen? You do not need to log in.{' '}
            <Link to="/public" className="font-semibold text-brand-700 hover:underline">
              Find a hospital
            </Link>
          </p>
        </div>

        <div>
          <h2 className="text-lg font-semibold text-navy-900">Demo accounts</h2>
          <p className="mt-1 text-sm text-slate-600">
            Click one to fill the form, then press Login. These work only until the real backend is connected.
          </p>

          <div className="mt-4 space-y-3">
            {/* Hospital Admin: ekta card, niche dropdown */}
            <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
              <button type="button" onClick={() => fillDemo(adminEmail)} className="flex w-full items-center gap-4 text-left">
                <IconBox icon={Stethoscope} />
                <div>
                  <p className="font-semibold text-navy-900">Hospital Admin</p>
                  <p className="text-sm text-slate-500">Update beds, ICU and oxygen</p>
                </div>
              </button>
              <select
                aria-label="Choose hospital"
                value={adminEmail}
                onChange={(e) => {
                  setAdminEmail(e.target.value)
                  fillDemo(e.target.value)
                }}
                className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              >
                {hospitalAdmins.map((h) => (
                  <option key={h.email} value={h.email}>
                    {h.hospital}
                  </option>
                ))}
              </select>
            </div>

            {otherAccounts.map((a) => (
              <button key={a.email} type="button" onClick={() => fillDemo(a.email)} className={demoCard}>
                <IconBox icon={a.icon} />
                <div>
                  <p className="font-semibold text-navy-900">{a.label}</p>
                  <p className="text-sm text-slate-500">{a.desc}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}