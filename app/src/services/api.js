import { hospitals, ambulances, auditLogs, incidentStats, demoUsers } from './mockData'
import { roleLabel } from './roles'

// Mock data er copy diye dei, jate page er state ar source ek na hoy
const copy = (list) => list.map((item) => ({ ...item }))

export async function getHospitals() {
  return copy(hospitals)
}

export async function getAmbulances() {
  return copy(ambulances)
}

export async function getAuditLogs() {
  return copy(auditLogs)
}

export async function getIncidentStats() {
  return incidentStats
}

export async function loginRequest(email, password) {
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

const availability = (on) => (on ? 'available' : 'not available')

// Hospital Admin nijer hospital er bed, ICU ar oxygen update kore
export async function updateHospital(id, changes, actor) {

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

// Ambulance Operator nijer ambulance er status bodlay
export async function updateAmbulanceStatus(id, status, actor) {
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