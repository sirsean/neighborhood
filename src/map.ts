import { decode, type Point } from './geo.ts';

export type LayerData = {
  parks: number[][][];
  water: number[][][];
  streets: [number, number[][]][];
};

type Shape = { paths: Point[][]; west: number; south: number; east: number; north: number };
function shape(paths: Point[][]): Shape {
  let west = Infinity,
    south = Infinity,
    east = -Infinity,
    north = -Infinity;
  for (const path of paths)
    for (const [x, y] of path) {
      west = Math.min(west, x);
      east = Math.max(east, x);
      south = Math.min(south, y);
      north = Math.max(north, y);
    }
  return { paths, west, south, east, north };
}

function projectLayer(paths: number[][]) {
  return shape(paths.map((p) => decode(p, 1e5)));
}

export function prepare(data: LayerData) {
  const roads: Shape[][] = [[], [], []];
  for (const [kind, lines] of data.streets) roads[kind].push(projectLayer(lines));
  return { parks: data.parks.map(projectLayer), water: data.water.map(projectLayer), roads };
}

export function draw(
  canvas: HTMLCanvasElement,
  position: Point,
  rings: Point[][],
  layers?: ReturnType<typeof prepare>,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const width = canvas.clientWidth,
    height = canvas.clientHeight;
  const ratio = Math.min(2, devicePixelRatio || 1);
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  ctx.scale(ratio, ratio);
  ctx.lineJoin = 'round';
  const region = shape(rings);
  const aspect = Math.cos((position[1] * Math.PI) / 180);
  const spanX = (region.east - region.west) * aspect,
    spanY = region.north - region.south;
  const scale = Math.max(
    Math.min(width, height) / 0.05,
    Math.min((width * 0.8) / spanX, (height * 0.38) / spanY, Math.min(width, height) / 0.012),
  );
  // Fit the boundary when possible and keep the user's marker in view on large areas.
  const centerX = width / 2,
    centerY = height * 0.37;
  const offsetX = Math.max(
    -width * 0.32,
    Math.min(width * 0.32, (position[0] - (region.west + region.east) / 2) * aspect * scale),
  );
  const offsetY = Math.max(
    -height * 0.135,
    Math.min(height * 0.135, ((region.south + region.north) / 2 - position[1]) * scale),
  );
  const px = centerX + offsetX,
    py = centerY + offsetY;
  const projectX = (x: number) => px + (x - position[0]) * scale * aspect;
  const projectY = (y: number) => py - (y - position[1]) * scale;
  function trace(c: CanvasRenderingContext2D, s: Shape) {
    if (
      projectX(s.west) > width ||
      projectX(s.east) < 0 ||
      projectY(s.north) > height ||
      projectY(s.south) < 0
    )
      return false;
    for (const line of s.paths) {
      for (let i = 0; i < line.length; i++) {
        const x = projectX(line[i][0]),
          y = projectY(line[i][1]);
        if (i === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
    }
    return true;
  }
  if (layers) {
    for (const [items, color] of [
      [layers.parks, '#104638'],
      [layers.water, '#143978'],
    ] as const) {
      ctx.fillStyle = color;
      for (const area of items) {
        ctx.beginPath();
        if (trace(ctx, area)) ctx.fill('evenodd');
      }
    }
    layers.roads.forEach((roads, index) => {
      ctx.beginPath();
      for (const road of roads) trace(ctx, road);
      ctx.strokeStyle = ['#383365', '#675baa', '#9783ed'][index];
      ctx.lineWidth = [1, 1.35, 1.8][index];
      ctx.stroke();
    });
  }
  ctx.beginPath();
  trace(ctx, region);
  ctx.fillStyle = '#00e1ed23';
  ctx.fill('evenodd');
  ctx.strokeStyle = '#4cfbe9';
  ctx.lineWidth = 2;
  ctx.shadowBlur = 9;
  ctx.shadowColor = '#25f0ff';
  ctx.stroke();
  ctx.shadowBlur = 0;
  return { px, py };
}
