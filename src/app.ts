import neighborhoods from '../data/neighborhoods.json?url';
import communities from '../data/communities.json?url';
import map from '../data/map.json?url';
import { locate, type Point, type Region, type Match } from './geo.ts';
import { draw, prepare, type LayerData } from './map.ts';

const urls = { neighborhoods, communities, map };
type Dataset = keyof typeof urls;
declare const __HASHES__: Record<Dataset, string>;
const ui = {
  main: document.querySelector('main')!,
  canvas: document.querySelector('canvas')!,
  pin: document.querySelector<HTMLElement>('#pin')!,
  radar: document.querySelector<HTMLElement>('.radar')!,
  label: document.querySelector('#label')!,
  title: document.querySelector('h1')!,
  hint: document.querySelector('#hint')!,
  detail: document.querySelector<HTMLElement>('#detail')!,
  status: document.querySelector('#status')!,
  action: document.querySelector<HTMLButtonElement>('#go')!,
};
let current = 0;
let stopDrawing = () => {};
let layers: ReturnType<typeof prepare> | undefined;
const cache = new Map<Dataset, Promise<unknown>>();

function load<T>(name: Dataset): Promise<T> {
  if (!cache.has(name)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const pending = fetch(urls[name], { signal: controller.signal, integrity: __HASHES__[name] })
      .then((response) => {
        if (!response.ok) throw new Error('Data unavailable');
        return response.json();
      })
      .catch((error) => {
        cache.delete(name);
        throw error;
      })
      .finally(() => clearTimeout(timer));
    cache.set(name, pending);
  }
  return cache.get(name) as Promise<T>;
}

function show(
  state: 'loading' | 'error' | 'found' | 'idle',
  label: string,
  title: string,
  hint: string,
  status: string,
  action: string,
) {
  ui.main.dataset.state = state;
  ui.label.textContent = label;
  ui.title.textContent = title;
  ui.title.classList.toggle('long', title.length > 12);
  ui.hint.textContent = hint;
  ui.status.textContent = status;
  ui.radar.textContent = state === 'error' ? '!' : '+';
  ui.action.textContent = action;
  ui.action.onclick = state === 'loading' ? cancel : () => start(true);
}

function reset() {
  current++;
  stopDrawing();
  ui.pin.hidden = true;
  ui.canvas.hidden = true;
  ui.detail.hidden = true;
}
function cancel() {
  reset();
  show(
    'idle',
    'Chicago',
    'What Neighborhood?',
    'Your location stays on this device.',
    'Ready',
    'Locate me',
  );
}

const errors = {
  denied: [
    'Allow location',
    'Enable location for this site in your browser settings, then try again.',
    'Permission blocked',
  ],
  unavailable: [
    'No location',
    'Check that location services are on. Move near a window or step outside and try again.',
    'No signal',
  ],
  unsupported: [
    'Location unavailable',
    'Open this page in a browser with location access over HTTPS.',
    'Browser support',
  ],
  timeout: [
    'Still waiting',
    'Check the location prompt or move outside for a better signal, then try again.',
    'Timed out',
  ],
  data: [
    'Can’t load boundaries',
    'Check your internet connection and try downloading the Chicago map again.',
    'Data unavailable',
  ],
  outside: [
    'Outside Chicago',
    'This map only covers Chicago. If that seems wrong, turn on precise location and try again.',
    'Outside coverage',
  ],
  uncertain: [
    'Low accuracy',
    'Try enabling precise location or moving outside for a better fix.',
    'Weak signal',
  ],
} as const;
type Failure = keyof typeof errors;
function fail(reason: Failure) {
  const [title, hint, status] = errors[reason];
  show('error', 'Chicago neighborhoods', title, hint, status, 'Try again');
}
function position(precise: boolean): Promise<GeolocationCoordinates> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject('timeout'), 12000);
    try {
      if (!navigator.geolocation) {
        clearTimeout(timer);
        reject('unsupported');
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          clearTimeout(timer);
          resolve(pos.coords);
        },
        (error) => {
          clearTimeout(timer);
          reject(error.code === 1 ? 'denied' : error.code === 3 ? 'timeout' : 'unavailable');
        },
        { timeout: 10000, maximumAge: precise ? 0 : 15000, enableHighAccuracy: precise },
      );
    } catch {
      clearTimeout(timer);
      reject('unavailable');
    }
  });
}

async function displayMap(id: number, point: Point, match: Match) {
  function unavailable() {
    if (id !== current) return;
    ui.detail.textContent = 'Map detail unavailable. Your location was checked on this device.';
    ui.detail.hidden = false;
  }
  function render() {
    if (id !== current) return;
    try {
      ui.canvas.hidden = false;
      const { px, py } = draw(ui.canvas, point, match.rings, layers);
      ui.pin.style.left = px + 'px';
      ui.pin.style.top = py + 'px';
      ui.pin.hidden = false;
    } catch {
      ui.canvas.hidden = true;
      ui.pin.hidden = true;
      unavailable();
    }
  }
  render();
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(render);
    observer.observe(ui.main);
    stopDrawing = () => observer.disconnect();
  }
  if (!layers) {
    try {
      const data = await load<LayerData>('map');
      if (current !== id) return;
      layers = prepare(data);
      cache.delete('map');
      // A first visit is not yet controlled. Save artwork only after it was requested.
      if (
        import.meta.env.PROD &&
        'serviceWorker' in navigator &&
        !navigator.serviceWorker.controller
      ) {
        void navigator.serviceWorker.ready
          .then((reg) => reg.active?.postMessage('save-map'))
          .catch(() => {});
      }
      render();
    } catch {
      if (current === id) unavailable();
    }
  }
}

async function start(precise = false) {
  reset();
  const id = current;
  show(
    'loading',
    'Finding your position',
    'Locating…',
    'Allow location access if prompted. Your location stays on this device.',
    'Searching',
    'Cancel',
  );
  try {
    const [coords, regions] = await Promise.all([
      position(precise).then((coords) => {
        if (id === current) ui.title.textContent = 'Checking map…';
        return coords;
      }),
      load<Region[]>('neighborhoods'),
    ]);
    if (id !== current) return;
    const point: Point = [coords.longitude, coords.latitude];
    if (coords.accuracy > 1500) {
      fail('uncertain');
      return;
    }
    const neighborhood = locate(regions, point, coords.accuracy);
    const match =
      neighborhood ?? locate(await load<Region[]>('communities'), point, coords.accuracy);
    if (id !== current) return;
    if (!match) {
      fail(coords.accuracy > 100 ? 'uncertain' : 'outside');
      return;
    }
    show(
      'found',
      neighborhood ? 'You’re in' : 'Community area',
      match.name,
      match.approximate
        ? 'Approximate location. Try again for a more precise fix.'
        : neighborhood
          ? ''
          : 'No neighborhood boundary here. Showing the community area.',
      match.approximate ? 'Approximate' : 'Located',
      '↻ Locate again',
    );
    void displayMap(id, point, match);
  } catch (error) {
    if (id !== current) return;
    current++;
    fail(
      typeof error === 'string' && Object.prototype.hasOwnProperty.call(errors, error)
        ? (error as Failure)
        : 'data',
    );
  }
}
document
  .querySelector('#about')!
  .addEventListener('click', () => document.querySelector('dialog')!.showModal());
document.querySelector<HTMLElement>('#reload')!.hidden = true;
ui.action.hidden = false;
void start();
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
