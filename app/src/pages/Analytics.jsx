import { useEffect, useState } from 'react'
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, PieChart, Pie,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts'
import { BedDouble, HeartPulse, Ambulance, Siren } from 'lucide-react'
import { getHospitals, getAmbulances, getIncidentStats } from '../services/api'

// Chart er props e Tailwind class kaj kore na, tai ekhane hex lagbe.
// Ei rong gulo index.css er theme er shathe milie rakha (brand-600, brand-200, navy-600).
const COLORS = {
  teal: '#00a095',
  tealLight: '#8fe6df',
  navy: '#33498f',
  red: '#dc2626',
  amber: '#f59e0b',
  grid: '#e2e8f0',
}

function StatCard({ icon: Icon, value, label }) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
        <Icon size={26} />
      </div>
      <div>
        <p className="text-2xl font-bold text-navy-900">{value}</p>
        <p className="text-sm text-slate-500">{label}</p>
      </div>
    </div>
  )
}

function ChartCard({ title, subtitle, className = '', children }) {
  return (
    <div className={`rounded-2xl border border-slate-100 bg-white p-5 shadow-sm ${className}`}>
      <h3 className="font-semibold text-navy-900">{title}</h3>
      <p className="text-sm text-slate-500">{subtitle}</p>
      {/* ResponsiveContainer er parent e fixed height lagbe, nahole chart blank hoy */}
      <div className="mt-4 h-72">{children}</div>
    </div>
  )
}

export default function Analytics() {
  const [data, setData] = useState(null)

  useEffect(() => {
    Promise.all([getHospitals(), getAmbulances(), getIncidentStats()]).then(
      ([hospitals, ambulances, stats]) => setData({ hospitals, ambulances, stats })
    )
  }, [])

  if (!data) return <p className="p-8 text-slate-500">Loading...</p>

  const { hospitals, ambulances, stats } = data

  const totalBeds = hospitals.reduce((t, h) => t + h.totalBeds, 0)
  const freeBeds = hospitals.reduce((t, h) => t + h.availableBeds, 0)
  const icuFree = hospitals.reduce((t, h) => t + h.icuAvailable, 0)
  const freeAmbulances = ambulances.filter((a) => a.status === 'available').length
  const weekIncidents = stats.trend.reduce((t, d) => t + d.total, 0)

  const occupancy = Math.round(((totalBeds - freeBeds) / totalBeds) * 100)

  const bedData = hospitals.map((h) => ({
    name: h.name.split(' ')[0],
    Occupied: h.totalBeds - h.availableBeds,
    Free: h.availableBeds,
  }))

  const ambulanceData = [
    { name: 'Available', value: freeAmbulances, fill: COLORS.teal },
    { name: 'Busy', value: ambulances.length - freeAmbulances, fill: COLORS.amber },
  ]

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-bold text-navy-900">Analytics</h1>
      <p className="mt-1 text-slate-600">Resource usage and incident trends at a glance</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={BedDouble} value={`${occupancy}%`} label="Bed occupancy" />
        <StatCard icon={HeartPulse} value={icuFree} label="ICU beds free" />
        <StatCard icon={Ambulance} value={`${freeAmbulances} / ${ambulances.length}`} label="Ambulances free" />
        <StatCard icon={Siren} value={weekIncidents} label="Incidents, last 7 days" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <ChartCard title="Incident trend" subtitle="Daily incidents over the last 7 days" className="lg:col-span-2">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={stats.trend}>
              <CartesianGrid strokeDasharray="3 3" stroke={COLORS.grid} />
              <XAxis dataKey="day" tick={{ fontSize: 12 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="total" name="All incidents" stroke={COLORS.teal} strokeWidth={3} dot={{ r: 4 }} />
              <Line type="monotone" dataKey="critical" name="Critical" stroke={COLORS.red} strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Ambulance status" subtitle="Available vs busy right now">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={ambulanceData} dataKey="value" nameKey="name" innerRadius={60} outerRadius={90} paddingAngle={3} />
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Bed occupancy by hospital" subtitle="Occupied and free beds" className="lg:col-span-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={bedData}>
              <CartesianGrid strokeDasharray="3 3" stroke={COLORS.grid} />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="Occupied" stackId="beds" fill={COLORS.navy} />
              <Bar dataKey="Free" stackId="beds" fill={COLORS.tealLight} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Incidents by type" subtitle="Last 7 days" className="lg:col-span-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stats.byType} layout="vertical" margin={{ left: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={COLORS.grid} horizontal={false} />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
              <YAxis type="category" dataKey="type" width={140} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="count" name="Incidents" fill={COLORS.teal} radius={[0, 6, 6, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <p className="mt-6 text-xs text-slate-400">
        Bed and ambulance charts use the same data as the Hospitals and Ambulances pages. Incident figures are demo
        data until the backend is connected.
      </p>
    </div>
  )
}