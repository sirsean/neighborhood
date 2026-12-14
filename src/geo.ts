import contains from 'point-in-polygon-hao';

export type Point = [number, number];
export type Region = [string, [number, number, number, number], number[][]];
export interface Match {
  name: string;
  rings: Point[][];
  approximate: boolean;
}

export function decode(values: number[], scale: number): Point[] {
  const points: Point[] = [];
  let x = 0,
    y = 0;
  for (let i = 0; i < values.length; i += 2) {
    x += values[i];
    y += values[i + 1];
    points.push([x / scale, y / scale]);
  }
  return points;
}

// Test the reported accuracy circle against each segment in a local metric plane.
function nearEdge([x, y]: Point, ring: Point[], accuracy: number) {
  const longitudeScale = 111320 * Math.cos((y * Math.PI) / 180);
  for (let i = 1; i < ring.length; i++) {
    const [u, v] = ring[i - 1],
      [s, t] = ring[i];
    const a = (x - u) * longitudeScale,
      b = (y - v) * 111320;
    const dx = (s - u) * longitudeScale,
      dy = (t - v) * 111320;
    const fraction = Math.min(1, Math.max(0, (a * dx + b * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(a - fraction * dx, b - fraction * dy) <= accuracy) return true;
  }
  return false;
}

export function locate(regions: Region[], point: Point, accuracy: number): Match | undefined {
  const [x, y] = point;
  let match: Match | undefined;
  for (const [name, [west, south, east, north], encoded] of regions) {
    if (x < west - 1e-6 || x > east + 1e-6 || y < south - 1e-6 || y > north + 1e-6) continue;
    const rings = encoded.map((p) => decode(p, 1e6));
    const result = contains(point, rings);
    if (result === false) continue;
    if (match) {
      match.approximate = true;
      break;
    }
    match = {
      name,
      rings,
      approximate:
        result === 0 || accuracy > 100 || rings.some((r) => nearEdge(point, r, accuracy)),
    };
  }
  return match;
}
