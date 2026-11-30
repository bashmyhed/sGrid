export const hospitals = [
  { id: 1, name: 'City General Hospital', area: 'Salt Lake', lat: 22.5867, lng: 88.4171, totalBeds: 200, availableBeds: 34, icuAvailable: 5, oxygen: true },
  { id: 2, name: 'Lifeline Care Centre', area: 'Howrah', lat: 22.589, lng: 88.315, totalBeds: 120, availableBeds: 0, icuAvailable: 0, oxygen: true },
  { id: 3, name: 'Sunrise Medical Institute', area: 'Dum Dum', lat: 22.62, lng: 88.415, totalBeds: 80, availableBeds: 12, icuAvailable: 2, oxygen: false },
  { id: 4, name: 'Metro Trauma Hospital', area: 'Park Street', lat: 22.5535, lng: 88.352, totalBeds: 150, availableBeds: 21, icuAvailable: 7, oxygen: true },
]

export const ambulances = [
  { id: 1, code: 'AMB-101', area: 'Salt Lake', lat: 22.578, lng: 88.408, status: 'available', type: 'ALS' },
  { id: 2, code: 'AMB-102', area: 'Howrah', lat: 22.583, lng: 88.335, status: 'busy', type: 'BLS' },
  { id: 3, code: 'AMB-103', area: 'Dum Dum', lat: 22.612, lng: 88.4, status: 'available', type: 'BLS' },
  { id: 4, code: 'AMB-104', area: 'Park Street', lat: 22.557, lng: 88.36, status: 'available', type: 'ALS' },
  { id: 5, code: 'AMB-105', area: 'Garia', lat: 22.465, lng: 88.39, status: 'busy', type: 'ALS' },
  { id: 6, code: 'AMB-106', area: 'New Town', lat: 22.58, lng: 88.48, status: 'available', type: 'BLS' },
]

export const auditLogs = [
  { id: 1, time: '2026-11-28T09:42:00+05:30', actor: 'Dr. A. Sen', role: 'Hospital Admin', category: 'hospital', action: 'Beds updated', target: 'City General Hospital', details: 'Available beds 40 → 34' },
  { id: 2, time: '2026-11-28T09:35:00+05:30', actor: 'Ravi (AMB-104)', role: 'Ambulance Operator', category: 'ambulance', action: 'Status changed', target: 'AMB-104', details: 'busy → available' },
  { id: 3, time: '2026-11-28T09:12:00+05:30', actor: 'System', role: 'Matching engine', category: 'incident', action: 'Incident created', target: 'Incident #48213', details: 'High · Road accident · Park Street' },
  { id: 4, time: '2026-11-28T09:13:00+05:30', actor: 'Control Room', role: 'Dispatcher', category: 'incident', action: 'Dispatch confirmed', target: 'Incident #48213', details: 'AMB-104 → Metro Trauma Hospital' },
  { id: 5, time: '2026-11-28T08:50:00+05:30', actor: 'Nurse S. Roy', role: 'Hospital Admin', category: 'hospital', action: 'ICU updated', target: 'Metro Trauma Hospital', details: 'ICU available 9 → 7' },
  { id: 6, time: '2026-11-28T08:20:00+05:30', actor: 'Dr. M. Das', role: 'Hospital Admin', category: 'hospital', action: 'Oxygen status', target: 'Sunrise Medical Institute', details: 'Oxygen available → not available' },
  { id: 7, time: '2026-11-27T22:05:00+05:30', actor: 'Imran (AMB-102)', role: 'Ambulance Operator', category: 'ambulance', action: 'Status changed', target: 'AMB-102', details: 'available → busy' },
  { id: 8, time: '2026-11-27T21:40:00+05:30', actor: 'System', role: 'Matching engine', category: 'incident', action: 'Incident created', target: 'Incident #48177', details: 'Critical · Cardiac emergency · Salt Lake' },
  { id: 9, time: '2026-11-27T21:41:00+05:30', actor: 'Control Room', role: 'Dispatcher', category: 'incident', action: 'Dispatch confirmed', target: 'Incident #48177', details: 'AMB-101 → City General Hospital' },
  { id: 10, time: '2026-11-27T18:15:00+05:30', actor: 'Dr. P. Ghosh', role: 'Hospital Admin', category: 'hospital', action: 'Beds updated', target: 'Lifeline Care Centre', details: 'Available beds 6 → 0' },
]

export const incidentStats = {
  trend: [
    { day: 'Sun 22', total: 12, critical: 2 },
    { day: 'Mon 23', total: 15, critical: 4 },
    { day: 'Tue 24', total: 11, critical: 2 },
    { day: 'Wed 25', total: 17, critical: 5 },
    { day: 'Thu 26', total: 14, critical: 3 },
    { day: 'Fri 27', total: 19, critical: 6 },
    { day: 'Sat 28', total: 8, critical: 2 },
  ],
  byType: [
    { type: 'Road accident', count: 31 },
    { type: 'Cardiac emergency', count: 22 },
    { type: 'Breathing difficulty', count: 14 },
    { type: 'Stroke', count: 9 },
    { type: 'Burns', count: 6 },
    { type: 'Other', count: 14 },
  ],
}

// Shudhu demo. Asol password kokhono frontend e thake na, backend check kore.
// Shudhu demo. Asol password kokhono frontend e thake na, backend check kore.
// Prottek hospital admin shudhu nijer hospital er shathe bandha (hospitalId).
// Shudhu demo. Asol password kokhono frontend e thake na, backend check kore.
// Hospital admin ekta hospital er shathe, ambulance operator ekta ambulance er shathe bandha.
export const demoUsers = [
  { id: 1, name: 'Dr. A. Sen', email: 'hospital@sgrid.demo', password: 'demo123', role: 'hospital_admin', hospitalId: 1 },
  { id: 4, name: 'Dr. P. Ghosh', email: 'lifeline@sgrid.demo', password: 'demo123', role: 'hospital_admin', hospitalId: 2 },
  { id: 5, name: 'Dr. M. Das', email: 'sunrise@sgrid.demo', password: 'demo123', role: 'hospital_admin', hospitalId: 3 },
  { id: 6, name: 'Nurse S. Roy', email: 'metro@sgrid.demo', password: 'demo123', role: 'hospital_admin', hospitalId: 4 },
  { id: 7, name: 'Suman', email: 'amb101@sgrid.demo', password: 'demo123', role: 'ambulance_operator', ambulanceId: 1 },
  { id: 8, name: 'Imran', email: 'amb102@sgrid.demo', password: 'demo123', role: 'ambulance_operator', ambulanceId: 2 },
  { id: 9, name: 'Joy', email: 'amb103@sgrid.demo', password: 'demo123', role: 'ambulance_operator', ambulanceId: 3 },
  { id: 2, name: 'Ravi', email: 'ambulance@sgrid.demo', password: 'demo123', role: 'ambulance_operator', ambulanceId: 4 },
  { id: 10, name: 'Kabir', email: 'amb105@sgrid.demo', password: 'demo123', role: 'ambulance_operator', ambulanceId: 5 },
  { id: 11, name: 'Anwar', email: 'amb106@sgrid.demo', password: 'demo123', role: 'ambulance_operator', ambulanceId: 6 },
  { id: 3, name: 'Control Room', email: 'dispatcher@sgrid.demo', password: 'demo123', role: 'dispatcher' },
]