import { Routes, Route } from 'react-router-dom'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import { ROLES } from './services/roles'
import Home from './pages/Home'
import Hospitals from './pages/Hospitals'
import Ambulances from './pages/Ambulances'
import Incidents from './pages/Incidents'
import Public from './pages/Public'
import Analytics from './pages/Analytics'
import Audit from './pages/Audit'
import Login from './pages/Login'
import HospitalDashboard from './pages/HospitalDashboard'
import AmbulanceDashboard from './pages/AmbulanceDashboard'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        {/* Sobar jonno */}
        <Route path="/" element={<Home />} />
        <Route path="/hospitals" element={<Hospitals />} />
        <Route path="/incidents" element={<Incidents />} />
        <Route path="/public" element={<Public />} />
        <Route path="/login" element={<Login />} />

        {/* Je kono logged in staff */}
        <Route element={<ProtectedRoute />}>
          <Route path="/ambulances" element={<Ambulances />} />
        </Route>

        {/* Shudhu Hospital Admin */}
        <Route element={<ProtectedRoute roles={[ROLES.HOSPITAL_ADMIN]} />}>
          <Route path="/manage/hospital" element={<HospitalDashboard />} />
        </Route>

        {/* Shudhu Ambulance Operator */}
        <Route element={<ProtectedRoute roles={[ROLES.AMBULANCE_OPERATOR]} />}>
          <Route path="/manage/ambulance" element={<AmbulanceDashboard />} />
        </Route>

        {/* Shudhu Control Room */}
        <Route element={<ProtectedRoute roles={[ROLES.DISPATCHER]} />}>
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/audit" element={<Audit />} />
        </Route>

        <Route path="*" element={<h1 className="p-8 text-2xl font-bold">Page not found</h1>} />
      </Route>
    </Routes>
  )
}