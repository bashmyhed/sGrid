import { hospitals, ambulances, auditLogs, incidentStats, demoUsers } from './mockData'
import { findMatch } from './matching'
import { roleLabel } from './roles'

// Backend ready hole USE_MOCK = false koro
const USE_MOCK = true
// Port ta placeholder, Pranoy er server er asol port jene bodle nio
const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080'

async function request(path, options) {
  const res = await fetch(`${BASE_URL}${path}`, options)
  if (!res.ok) throw new Error(`Request failed: ${res.status}`)
  return res.json()
}

// Mock data er copy diye dei, jate page er state ar source ek na hoy
const copy = (list) => list.map((item) => ({ ...item }))

export async function getHospitals() {
  if (USE_MOCK) return copy(hospitals)
  return request('/api/hospitals')
}

export async function getAmbulances() {
  if (USE_MOCK) return copy(ambulances)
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
  if (USE_MOCK) return copy(auditLogs)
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

const availability = (on) => (on ? 'available' : 'not available')

// Hospital Admin nijer hospital er bed, ICU ar oxygen update kore
export async function updateHospital(id, changes, actor) {
  if (USE_MOCK) {

    // Backend er moto: shudhu nijer hospital edit kora jabe (asol backend e eta 403 dey)
    if (actor.role !== 'hospital_admin' || actor.hospitalId !== id) {
      throw new Error('You can only update your own hospital')
    }

    // Ekhane ami backend er moto kaj kori: validate, update, audit log
    const h = hospitals.find((x) => x.id === id)
    if (!h) throw new Error('Hospital not found')

    const { availableBeds, icuAvailable, oxygen } = changes
    if (!Number.isInteger(availableBeds) || availableBeds < 0 || availableBeds > h.totalBeds) {
      throw new Error(`Available beds must be a whole number from 0 to ${h.totalBeds}`)
    }
    if (!Number.isInteger(icuAvailable) || icuAvailable < 0) {
      throw new Error('ICU beds must be a whole number, 0 or more')
    }
    if (typeof oxygen !== 'boolean') throw new Error('Oxygen must be on or off')

    const notes = []
    if (availableBeds !== h.availableBeds) notes.push(`Available beds ${h.availableBeds} → ${availableBeds}`)
    if (icuAvailable !== h.icuAvailable) notes.push(`ICU available ${h.icuAvailable} → ${icuAvailable}`)
    if (oxygen !== h.oxygen) notes.push(`Oxygen ${availability(h.oxygen)} → ${availability(oxygen)}`)

    Object.assign(h, { availableBeds, icuAvailable, oxygen })

    if (notes.length > 0) {
      auditLogs.unshift({
        id: Date.now(),
        time: new Date().toISOString(),
        actor: actor.name,
        role: roleLabel[actor.role],
        category: 'hospital',
        action: 'Resources updated',
        target: h.name,
        details: notes.join(' · '),
      })
    }
    return { ...h }
  }
  // Asol backend e actor token theke jane, tai alada pathate hoy na
  return request(`/api/hospitals/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes),
  })
}

// Ambulance Operator nijer ambulance er status bodlay
export async function updateAmbulanceStatus(id, status, actor) {
  if (USE_MOCK) {
    // Backend er moto: nijer ambulance chhara onno ta edit kora jabe na
    if (actor.role !== 'ambulance_operator' || actor.ambulanceId !== id) {
      throw new Error('You can only update your own ambulance')
    }
    if (status !== 'available' && status !== 'busy') throw new Error('Invalid status')

    const a = ambulances.find((x) => x.id === id)
    if (!a) throw new Error('Ambulance not found')

    // Status sotti bodlale-i audit entry hoy
    if (a.status !== status) {
      auditLogs.unshift({
        id: Date.now(),
        time: new Date().toISOString(),
        actor: `${actor.name} (${a.code})`,
        role: roleLabel[actor.role],
        category: 'ambulance',
        action: 'Status changed',
        target: a.code,
        details: `${a.status} → ${status}`,
      })
      a.status = status
    }
    return { ...a }
  }
  // Asol backend e ambulance id token theke ashe
  return request(`/api/ambulances/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  })
}