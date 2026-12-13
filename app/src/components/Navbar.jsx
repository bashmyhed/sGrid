import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { Menu, X, Siren, LogIn, LogOut } from 'lucide-react'
import Logo from './Logo'
import { useAuth } from '../hooks/useAuth'
import { ROLES, roleLabel } from '../services/roles'

// roles na thakle sobar jonno. roles thakle shudhu oi role er logged in user dekhbe.
const links = [
  { to: '/', label: 'Home' },
  { to: '/hospitals', label: 'Hospitals' },
  { to: '/ambulances', label: 'Ambulances', roles: Object.values(ROLES) },
  { to: '/incidents', label: 'Incidents' },
  { to: '/public', label: 'Citizen View' },
  { to: '/manage/hospital', label: 'My Hospital', roles: [ROLES.HOSPITAL_ADMIN] },
  { to: '/manage/ambulance', label: 'My Ambulance', roles: [ROLES.AMBULANCE_OPERATOR] },
  { to: '/analytics', label: 'Analytics', roles: [ROLES.DISPATCHER] },
  { to: '/audit', label: 'Audit', roles: [ROLES.DISPATCHER] },
]

const desktopLink = ({ isActive }) =>
  `whitespace-nowrap rounded-lg px-2.5 py-2 text-base font-medium transition ${
    isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50 hover:text-brand-700'
  }`

const mobileLink = ({ isActive }) =>
  `block rounded-lg px-4 py-3 text-base font-medium ${
    isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-700 hover:bg-slate-50'
  }`

function UserMenu({ user, onLogout }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  // Menu er baire click korle menu bondho hobe
  useEffect(() => {
    function handleClick(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        aria-label="Account menu"
        className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-700 transition hover:bg-brand-200"
      >
        {user.name.charAt(0)}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-60 rounded-xl border border-slate-100 bg-white p-2 shadow-lg">
          <div className="px-3 py-2">
            <p className="font-semibold text-navy-900">{user.name}</p>
            <p className="text-sm text-slate-500">{roleLabel[user.role]}</p>
          </div>
          <hr className="my-1 border-slate-100" />
          <button
            onClick={() => {
              setOpen(false)
              onLogout()
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-slate-700 hover:bg-slate-50"
          >
            <LogOut size={18} />
            Logout
          </button>
        </div>
      )}
    </div>
  )
}

export default function Navbar() {
  const [open, setOpen] = useState(false)
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const visibleLinks = links.filter((l) => !l.roles || (user && l.roles.includes(user.role)))

  function handleLogout() {
    logout()
    setOpen(false)
    navigate('/')
  }

  return (
    <header className="sticky top-0 z-20 border-b border-slate-100 bg-white/95 backdrop-blur">
      <nav className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-4 px-4">
        <Link to="/" className="flex shrink-0 items-center gap-3" onClick={() => setOpen(false)}>
          <Logo className="h-10 w-10" />
          <span className="whitespace-nowrap text-lg font-bold tracking-tight text-navy-700 sm:text-2xl">
            Sanjeevani<span className="text-brand-500">Grid</span>
          </span>
        </Link>

        <ul className="hidden items-center gap-0.5 xl:flex">
          {visibleLinks.map((l) => (
            <li key={l.to}>
              <NavLink to={l.to} end={l.to === '/'} className={desktopLink}>
                {l.label}
              </NavLink>
            </li>
          ))}
        </ul>

        <div className="flex shrink-0 items-center gap-2">
          {user ? (
            <UserMenu user={user} onLogout={handleLogout} />
          ) : (
            <Link
              to="/login"
              className="flex items-center gap-2 rounded-full border border-navy-600 px-4 py-2.5 text-base font-semibold text-navy-700 hover:bg-navy-50"
            >
              <LogIn size={18} />
              <span className="hidden sm:inline">Login</span>
            </Link>
          )}

          <Link
            to="/public"
            className="flex items-center gap-2 rounded-full bg-red-600 px-4 py-2.5 text-base font-semibold text-white shadow-sm hover:bg-red-700 sm:px-5"
          >
            <Siren size={18} />
            <span className="hidden sm:inline">Emergency</span>
          </Link>

          <button
            className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 xl:hidden"
            onClick={() => setOpen(!open)}
            aria-label="Toggle menu"
          >
            {open ? <X size={26} /> : <Menu size={26} />}
          </button>
        </div>
      </nav>

      {open && (
        <div className="border-t border-slate-100 bg-white px-4 py-3 xl:hidden">
          {user && (
            <p className="px-4 pb-2 text-sm text-slate-500">
              Signed in as <span className="font-semibold text-navy-900">{user.name}</span> · {roleLabel[user.role]}
            </p>
          )}
          <ul>
            {visibleLinks.map((l) => (
              <li key={l.to}>
                <NavLink to={l.to} end={l.to === '/'} className={mobileLink} onClick={() => setOpen(false)}>
                  {l.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      )}
    </header>
  )
}