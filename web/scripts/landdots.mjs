// Dots on land for the globe: an equal-area grid tested against Natural Earth 110m land (public domain, via world-atlas).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';
import { geoContains } from 'd3-geo';

const require = createRequire(import.meta.url);
const topo = JSON.parse(readFileSync(require.resolve('world-atlas/land-110m.json'), 'utf8'));
const land = feature(topo, topo.objects.land);
const STEP = 1.8; // degrees of latitude between rows
const dots = [];
for (let lat = -58; lat <= 80; lat += STEP) {
  const n = Math.max(1, Math.round((360 / STEP) * Math.cos((lat * Math.PI) / 180)));
  for (let i = 0; i < n; i++) {
    const lon = -180 + (i + 0.5) * (360 / n);
    if (geoContains(land, [lon, lat])) dots.push([Math.round(lat * 10) / 10, Math.round(lon * 10) / 10]);
  }
}
writeFileSync(new URL('../src/data/landdots.json', import.meta.url), JSON.stringify(dots));
console.log(`${dots.length} land dots`);
