import {describe, expect, it} from 'vitest';
import {
  buildGeodesicCoordinates,
  calculateRouteDistanceKm,
  formatDistanceKm,
  haversineDistanceKm,
} from './geo.utils';

describe('geo.utils', () => {
  it('computes Haversine distance accurately for known city pairs', () => {
    const london = {lat: 51.5074, lng: -0.1278};
    const paris = {lat: 48.8566, lng: 2.3522};
    const distance = haversineDistanceKm(london, paris);
    expect(distance).toBeGreaterThan(340);
    expect(distance).toBeLessThan(350);

    expect(haversineDistanceKm(london, london)).toBeCloseTo(0, 5);
  });

  it('sums consecutive multi-stop route distance in array order (London → Paris → Rome)', () => {
    const points = [
      {lat: 51.5074, lng: -0.1278}, // London
      {lat: 48.8566, lng: 2.3522}, // Paris
      {lat: 41.9028, lng: 12.4964}, // Rome
    ];

    expect(calculateRouteDistanceKm([])).toBe(0);
    expect(calculateRouteDistanceKm([points[0]])).toBe(0);

    const total = calculateRouteDistanceKm(points);
    // London→Paris (~344 km) + Paris→Rome (~1,105 km) ≈ 1,449 km
    expect(total).toBeGreaterThan(1435);
    expect(total).toBeLessThan(1465);

    // Order matters (array order is route order in v3)
    const reversedMiddle = [points[2], points[0], points[1]];
    expect(calculateRouteDistanceKm(reversedMiddle)).not.toBeCloseTo(total, 1);
  });

  it('formats distances with rounding, clamping, and thousands separators', () => {
    expect(formatDistanceKm(0)).toBe('0 km');
    expect(formatDistanceKm(-25)).toBe('0 km');
    expect(formatDistanceKm(343.6)).toBe('344 km');
    expect(formatDistanceKm(1449.2)).toBe('1,449 km');
    expect(formatDistanceKm(12345.9)).toBe('12,346 km');
  });

  it('builds great-circle geodesic coordinates curving north and unwrapping antimeridian', () => {
    const london = {lat: 51.5074, lng: -0.1278};
    const tokyo = {lat: 35.6762, lng: 139.6503};
    const arc = buildGeodesicCoordinates(london, tokyo, 32);
    expect(arc.length).toBe(33);
    const midpoint = arc[16];
    // Great-circle London → Tokyo arches well north of the linear latitude midpoint (~43.6°)
    expect(midpoint[1]).toBeGreaterThan(60);

    // Coincident points collapse cleanly
    expect(buildGeodesicCoordinates(london, london)).toEqual([
      [london.lng, london.lat],
      [london.lng, london.lat],
    ]);

    // Trans-Pacific San Francisco → Tokyo unwraps longitudes with no >180° jump
    const sfo = {lat: 37.7749, lng: -122.4194};
    const pacificArc = buildGeodesicCoordinates(sfo, tokyo, 32);
    for (let i = 1; i < pacificArc.length; i++) {
      expect(Math.abs(pacificArc[i][0] - pacificArc[i - 1][0])).toBeLessThanOrEqual(
        180,
      );
    }
  });
});
