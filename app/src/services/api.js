import { hospitals, ambulances, auditLogs, incidentStats, demoUsers } from './mockData'
import { findMatch } from './matching'

// Backend ready hole USE_MOCK = false koro
const USE_MOCK = true
// Port ta placeholder, Pranoy er server er asol port jene bodle nio
const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080'

async function request(path, options) {
  const res = await fetch(`${BASE_URL}${path}`, options)
  if (!res.ok) throw new Error(`Request failed: ${res.status}`)
  return res.json()
}

export async function getHospitals() {
  if (USE_MOCK) return hospitals
  return request('/api/hospitals')
}

export async function getAmbulances() {
  if (USE_MOCK) return ambulances
  return request('/api/ambulances')
}

export async function createIncident(incident) {
  if (USE_MOCK) {
    return { id: Date.now(), ...findMatch(incident, hospitals, ambulances) }
  }
  return request('/api/incidents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(incident),
  })
}

export async function getAuditLogs() {
  if (USE_MOCK) return auditLogs
  return request('/api/audit')
}

export async function getIncidentStats() {
  if (USE_MOCK) return incidentStats
  return request('/api/analytics/incidents')
}

export async function loginRequest(email, password) {
  if (USE_MOCK) {
    const found = demoUsers.find(
      (u) => u.email === email.trim().toLowerCase() && u.password === password
    )
    if (!found) throw new Error('Invalid email or password')
    // password ke user object e rakhi na
    const user = {
      id: found.id,
      name: found.name,
      role: found.role,
      hospitalId: found.hospitalId,
      ambulanceId: found.ambulanceId,
    }
    return { token: 'demo-token', user }
  }
  return request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
}