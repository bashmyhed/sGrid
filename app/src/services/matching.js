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
