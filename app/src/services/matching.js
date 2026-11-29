const EARTH_RADIUS_KM = 6371
const AVG_SPEED_KMH = 30 // city te gorosh gotir andaj, ETA er jonno

const toRad = (deg) => (deg * Math.PI) / 180

// Duto point er moddhe distance (km), Haversine formula
export function haversine(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a))
}

// Distance theke pouchhonor shomoy (minute)
export function eta(distanceKm) {
  return Math.max(1, Math.round((distanceKm / AVG_SPEED_KMH) * 60))
}

// Prottek item e distanceKm jog kore, kachhe theke dure sajay
function rankByDistance(items, point) {
  return items
    .map((item) => ({ ...item, distanceKm: haversine(point.lat, point.lng, item.lat, item.lng) }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
}

export function findMatch(incident, hospitals, ambulances) {
  const point = { lat: incident.lat, lng: incident.lng }

  // Hospital: bed free, ICU/oxygen lagle seta thakte hobe
  const eligibleHospitals = hospitals.filter(
    (h) =>
      h.availableBeds > 0 &&
      (!incident.needsIcu || h.icuAvailable > 0) &&
      (!incident.needsOxygen || h.oxygen)
  )

  // Ambulance: shudhu free gulo. Critical hole ALS prefer kori (jodi ache)
  let freeAmbulances = ambulances.filter((a) => a.status === 'available')
  if (incident.severity === 'critical') {
    const als = freeAmbulances.filter((a) => a.type === 'ALS')
    if (als.length > 0) freeAmbulances = als
  }

  const rankedHospitals = rankByDistance(eligibleHospitals, point)
  const rankedAmbulances = rankByDistance(freeAmbulances, point)

  return {
    hospital: rankedHospitals[0] ?? null,
    ambulance: rankedAmbulances[0] ?? null,
    otherHospitals: rankedHospitals.slice(1, 3),
    otherAmbulances: rankedAmbulances.slice(1, 3),
  }
}