# What Neighborhood?

[What Neighborhood?](https://whatneighborhood.com/) identifies Chicago neighborhoods using the browser's location API. A TypeScript client checks the point against local polygons. The name appears before optional map detail loads. Coordinates stay in memory on the device. The app sends no location query, requests no location-specific tiles and uses no analytics.

## Development

Use Node 24+ and npm.

```sh
npm ci --ignore-scripts
npm run dev
```

Open localhost or use HTTPS for geolocation. Allow location when prompted. For a simulated point in Wicker Park, set latitude 41.9097 and longitude -87.6775 in Chrome DevTools Sensors.

```sh
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

Set CHROMIUM_PATH to an installed browser executable to use it instead of a Playwright download. The tests run against the production build. CI builds and tests on pull requests and pushes to master. It has no deployment credentials.

## Geography

The checked-in data snapshots make local builds independent of data portal availability. The lookup filters bounding boxes, respects holes and handles individual components of multipolygons. Boundary points, overlapping areas and low-precision readings are marked approximate. In a coverage gap such as Cloud Gate, the result is labeled as a community area. Neighborhood names and boundaries are informal.

- [Chicago Neighborhoods Map](https://chicagomap.zolk.com/about.html) by Kevin Zolkiewicz, [CC BY 3.0 US](https://creativecommons.org/licenses/by/3.0/us/). The 228 polygons in xml/chicago.kml were converted to delta-encoded coordinates at six decimal places. The publisher's download matched the existing file on December 14, 2026.
- [Community areas](https://data.cityofchicago.org/d/igwz-8jzy) from the City of Chicago. The 77 areas include 79 separate polygon components.
- [Street center lines](https://data.cityofchicago.org/d/pr57-gg9e), [hydrography](https://data.cityofchicago.org/d/knfe-65pw) and [Chicago Park District properties](https://data.cityofchicago.org/d/ejsh-fztr) from the Chicago Data Portal. These optional reference layers are simplified to five decimal places. The backdrop is illustrative and may omit recent changes.
- [Chakra Petch](https://github.com/m4rc1e/Chakra-Petch) is bundled locally under the [SIL Open Font License](public/font-license.txt).

To update the snapshots, review data/sources.json, update xml/chicago.kml if appropriate, start with an empty .data-cache directory and run `python3 scripts/geography.py`. The script uses the Python standard library. Review source checksums, count changes and geography fixture results before committing generated data. The app verifies downloaded data against the build's SHA-256 hashes.

## Release

Run `npm run deploy` with Wrangler authenticated to the Cloudflare account managing both zones. The same Worker serves [whatneighborhood.com](https://whatneighborhood.com/) and [neighborhood.sirsean.me](https://neighborhood.sirsean.me/). Each origin has its own location permission and offline cache.

Keep the proxied apex DNS record and HTTP-to-HTTPS redirect for whatneighborhood.com. Its HTTPS Worker route serves the new app before traffic reaches the old origin. The sirsean.me subdomain is a Worker custom domain. Both bindings are in `wrangler.jsonc`.

While the original AWS site remains available, removing just the whatneighborhood.com Worker route restores origin traffic for that hostname. Keep the subdomain binding in place. The original S3 and Lambda source is preserved at [47a2e40](https://github.com/sirsean/neighborhood/tree/47a2e4042744d40fbee4b79997ca5b3ae2f36904).

Verify a first visit over HTTPS, deny and then grant location, retry in a weak-signal area, and check offline reload after the service worker finishes installing. Offline use needs a prior successful installation and available device location. An online refresh checks the server for the latest HTML. If the request fails, returns an error, or takes over three seconds, the app uses the last verified offline snapshot. Each new worker activates after caching its complete core, without waiting for other tabs to close. A one-time migration from the original cache-first worker reloads the focused app tab. Other tabs can refresh at their own pace. To roll back, redeploy a known-good commit and verify in a new browser session.
