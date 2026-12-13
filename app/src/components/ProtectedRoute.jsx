import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { roleLabel } from '../services/roles'

// roles dile shudhu oi role gulo dhukte pabe. roles na dile je kono logged in user.
export default function ProtectedRoute({ roles }) {
  const { user } = useAuth()
  const location = useLocation()

  if (!user) {
    // Login er por ager page e fire asar jonno, ke kothay jete chaichhilo seta mone rakhi
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  if (roles && !roles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <ShieldAlert size={44} className="mx-auto text-red-500" />
        <h1 className="mt-4 text-2xl font-bold text-navy-900">Access denied</h1>
        <p className="mt-2 text-slate-600">This page is not available for the {roleLabel[user.role]} role.</p>
        <Link
          to="/"
          className="mt-6 inline-block rounded-full bg-linear-to-r from-brand-600 to-navy-600 px-6 py-3 font-semibold text-white shadow hover:opacity-90"
        >
          Go to Home
        </Link>
      </div>
    )
  }

  return <Outlet />
}