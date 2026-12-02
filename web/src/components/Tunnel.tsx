/** A wire-frame tunnel: rings shrinking toward a vanishing point, joined by spokes. */
export default function Tunnel() {
  const rings = Array.from({ length: 9 }, (_, i) => { const k = Math.pow(0.72, i); return { rx: 560 * k, ry: 300 * k, cy: 40 * (1 - k) }; });
  const spokes = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2);
  return (
    <svg className="tunnel" viewBox="-600 -340 1200 680" aria-hidden="true">
      {rings.map((r, i) => <ellipse key={i} cx="0" cy={r.cy} rx={r.rx} ry={r.ry} />)}
      {spokes.map((a, i) => <line key={i} x1={Math.cos(a) * 560} y1={Math.sin(a) * 300} x2={Math.cos(a) * 560 * 0.054} y2={40 * 0.95 + Math.sin(a) * 300 * 0.054} />)}
    </svg>
  );
}
