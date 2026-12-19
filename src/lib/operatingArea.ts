import { haversineKm } from './pricing.ts';

export interface OperatingArea {
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  geofencePolygon: Array<{ lat: number; lng: number }>;
}

export function isInsideOperatingArea(
  lat: number,
  lng: number,
  area: OperatingArea
): boolean {
  const polygon = area.geofencePolygon;
  if (polygon.length >= 3) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const current = polygon[i];
      const previous = polygon[j];
      const crossesLatitude = (current.lat > lat) !== (previous.lat > lat);
      const crossingLng =
        ((previous.lng - current.lng) * (lat - current.lat)) /
          (previous.lat - current.lat || Number.EPSILON) +
        current.lng;
      if (crossesLatitude && lng < crossingLng) inside = !inside;
    }
    return inside;
  }
  return haversineKm(lat, lng, area.centerLat, area.centerLng) <= area.radiusKm;
}
