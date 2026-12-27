import {Location} from '../models/trip.model';

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes great-circle distance in kilometers between two coordinates using the Haversine formula.
 */
export function haversineDistanceKm(
  a: {lat: number; lng: number},
  b: {lat: number; lng: number},
): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return EARTH_RADIUS_KM * c;
}

/**
 * Sums consecutive Haversine leg distances across stops sorted by order.
 */
export function calculateRouteDistanceKm(locations: Location[]): number {
  if (locations.length < 2) return 0;
  const sorted = [...locations].sort((a, b) => a.order - b.order);
  let total = 0;
  for (let i = 1; i < sorted.length; i++) {
    total += haversineDistanceKm(sorted[i - 1], sorted[i]);
  }
  return total;
}

/**
 * Formats a distance in kilometers with thousands separators.
 */
export function formatDistanceKm(km: number): string {
  const rounded = Math.round(Math.max(0, km));
  return `${rounded.toLocaleString('en-US')} km`;
}

/**
 * Generates great-circle geodesic coordinates between two points using spherical linear interpolation (SLERP),
 * with unwrapped longitudes to avoid horizontal tearing across the antimeridian.
 */
export function buildGeodesicCoordinates(
  from: {lat: number; lng: number},
  to: {lat: number; lng: number},
  segments?: number,
): [number, number][] {
  const lat1 = toRadians(from.lat);
  const lng1 = toRadians(from.lng);
  const lat2 = toRadians(to.lat);
  const lng2 = toRadians(to.lng);

  const cosLat1 = Math.cos(lat1);
  const x1 = cosLat1 * Math.cos(lng1);
  const y1 = cosLat1 * Math.sin(lng1);
  const z1 = Math.sin(lat1);

  const cosLat2 = Math.cos(lat2);
  const x2 = cosLat2 * Math.cos(lng2);
  const y2 = cosLat2 * Math.sin(lng2);
  const z2 = Math.sin(lat2);

  const dot = Math.max(-1, Math.min(1, x1 * x2 + y1 * y2 + z1 * z2));
  const omega = Math.acos(dot);

  if (omega < 1e-6 || Math.abs(Math.PI - omega) < 1e-4) {
    return [
      [from.lng, from.lat],
      [to.lng, to.lat],
    ];
  }

  const count =
    segments !== undefined
      ? Math.max(2, Math.trunc(segments))
      : Math.max(
          16,
          Math.min(64, Math.ceil(haversineDistanceKm(from, to) / 120)),
        );
  const sinOmega = Math.sin(omega);
  const coords: [number, number][] = [];

  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const a = Math.sin((1 - t) * omega) / sinOmega;
    const b = Math.sin(t * omega) / sinOmega;
    const x = a * x1 + b * x2;
    const y = a * y1 + b * y2;
    const z = a * z1 + b * z2;

    const lat = (Math.atan2(z, Math.sqrt(x * x + y * y)) * 180) / Math.PI;
    let lng = (Math.atan2(y, x) * 180) / Math.PI;

    if (coords.length > 0) {
      const prevLng = coords[coords.length - 1][0];
      while (lng - prevLng > 180) lng -= 360;
      while (lng - prevLng < -180) lng += 360;
    }

    coords.push([lng, lat]);
  }

  return coords;
}
