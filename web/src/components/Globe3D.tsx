'use client';
import { useEffect, useRef, useState } from 'react';
import type * as THREE from 'three';
import dots from '@/data/landdots.json';
import type { TrapEvent } from '@/lib/api';
import { useTrapStream } from '@/lib/stream';
import Planet from './Planet';

/**
 * The hero globe in WebGL: dotted land, a thin network mesh over it, a lit atmosphere, an orbit and stars. Drag to turn it.
 * Every real attack with a location raises a beam and a ring where it came from. Falls back to the 2D planet.
 */
type Api = { hit: (lat: number, lon: number, high: boolean) => void };
const D = Math.PI / 180;
const toVec = (lat: number, lon: number, r = 1): [number, number, number] => {
  const la = lat * D, lo = lon * D;
  return [r * Math.cos(la) * Math.sin(lo), r * Math.sin(la), r * Math.cos(la) * Math.cos(lo)];
};

export default function Globe3D({ initial }: { initial: TrapEvent[] }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const [fallback, setFallback] = useState(false);
  useTrapStream((e) => { if (e.geo) api.current?.hit(e.geo.lat, e.geo.lon, e.sev === 'high'); });

  useEffect(() => {
    const el = host.current!;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const probe = document.createElement('canvas');
    if (reduce || !(probe.getContext('webgl2') || probe.getContext('webgl'))) { Promise.resolve().then(() => setFallback(true)); return; }
    let disposed = false, raf = 0, cleanup = () => {};

    (async () => {
      const T3 = await import('three');
      const { EffectComposer } = await import('three/examples/jsm/postprocessing/EffectComposer.js');
      const { RenderPass } = await import('three/examples/jsm/postprocessing/RenderPass.js');
      const { UnrealBloomPass } = await import('three/examples/jsm/postprocessing/UnrealBloomPass.js');
      const { OutputPass } = await import('three/examples/jsm/postprocessing/OutputPass.js');
      if (disposed) return;

      const renderer = new T3.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      el.appendChild(renderer.domElement);
      const scene = new T3.Scene();
      const camera = new T3.PerspectiveCamera(32, 1, 0.1, 200);
      camera.position.set(0, 0, 4.2);

      const world = new T3.Group(); world.rotation.x = 0.28; scene.add(world);
      const spin = new T3.Group(); world.add(spin);

      // body: dark sphere that hides the far side
      spin.add(new T3.Mesh(new T3.SphereGeometry(0.995, 64, 48), new T3.MeshBasicMaterial({ color: '#050609' })));

      // land dots, brighter where they face the camera
      const pos = new Float32Array((dots as [number, number][]).length * 3);
      (dots as [number, number][]).forEach(([la, lo], i) => pos.set(toVec(la, lo, 1.0), i * 3));
      const dotGeo = new T3.BufferGeometry(); dotGeo.setAttribute('position', new T3.BufferAttribute(pos, 3));
      const dotMat = new T3.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { size: { value: 2.0 * renderer.getPixelRatio() } },
        vertexShader: `uniform float size; varying float vFace;
          void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * position);
            vFace = dot(n, normalize(-mv.xyz)); gl_PointSize = size; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `varying float vFace;
          void main(){ if (vFace < 0.0) discard; vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard;
            gl_FragColor = vec4(vec3(0.8, 0.83, 0.9), 0.08 + 0.62 * vFace); }`,
      });
      spin.add(new T3.Points(dotGeo, dotMat));

      // network mesh: sparse links between nearby land anchors (decoration, like a sensor web)
      const anchors = (dots as [number, number][]).filter((_, i) => i % 13 === 0).map(([la, lo]) => new T3.Vector3(...toVec(la, lo, 1.004)));
      const seg: number[] = [];
      anchors.forEach((a, i) => {
        const near = anchors.map((b, j) => ({ j, d: a.distanceTo(b) })).filter((x) => x.j !== i && x.d < 0.34).sort((x, y) => x.d - y.d).slice(0, 2);
        for (const { j } of near) if (j > i) seg.push(a.x, a.y, a.z, anchors[j].x, anchors[j].y, anchors[j].z);
      });
      const netGeo = new T3.BufferGeometry(); netGeo.setAttribute('position', new T3.Float32BufferAttribute(seg, 3));
      spin.add(new T3.LineSegments(netGeo, new T3.LineBasicMaterial({ color: '#c8cede', transparent: true, opacity: 0.12, depthWrite: false })));

      // atmosphere: fresnel glow just outside the surface
      const atm = new T3.Mesh(new T3.SphereGeometry(1.06, 64, 48), new T3.ShaderMaterial({
        transparent: true, side: T3.BackSide, blending: T3.AdditiveBlending, depthWrite: false,
        vertexShader: 'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec3 vN; void main(){ float i = pow(max(0.0, 0.62 - dot(vN, vec3(0.0, 0.0, 1.0))), 2.4); gl_FragColor = vec4(vec3(0.62, 0.7, 0.95) * i * 0.55, i * 0.6); }',
      }));
      world.add(atm);

      // orbit around the globe itself (it moves and tilts with it; the planet hides its far side), with a small satellite
      const orbitR = 1.32;
      const orbitPts = Array.from({ length: 256 }, (_, i) => { const a = (i / 256) * Math.PI * 2; return new T3.Vector3(Math.cos(a) * orbitR, 0, Math.sin(a) * orbitR); });
      const orbit = new T3.Group(); orbit.rotation.set(0.42, 0, -0.32); world.add(orbit);
      orbit.add(new T3.LineLoop(new T3.BufferGeometry().setFromPoints(orbitPts), new T3.LineBasicMaterial({ color: '#d8dcea', transparent: true, opacity: 0.22 })));
      const sat = new T3.Mesh(new T3.SphereGeometry(0.014, 12, 8), new T3.MeshBasicMaterial({ color: new T3.Color(1.6, 1.6, 1.7) }));
      orbit.add(sat);
      // stars
      const starPos = new Float32Array(1600 * 3); let s = 7;
      const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 1600; i++) { const v = new T3.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(30 + rnd() * 20); starPos.set([v.x, v.y, v.z], i * 3); }
      const stars = new T3.Points(new T3.BufferGeometry().setAttribute('position', new T3.BufferAttribute(starPos, 3)),
        new T3.PointsMaterial({ color: '#ffffff', size: 0.09, transparent: true, opacity: 0.7, depthWrite: false }));
      scene.add(stars);

      // attack markers: a dot, a ring that spreads, a beam that rises and fades
      type Marker = { g: THREE.Group; ring: THREE.Mesh; beam: THREE.Mesh; t0: number; hot: boolean };
      const markers: Marker[] = [];
      const ringGeo = new T3.RingGeometry(0.012, 0.015, 40);
      const beamGeo = new T3.CylinderGeometry(0.0035, 0.0035, 1, 6); beamGeo.translate(0, 0.5, 0);
      const dotM = new T3.SphereGeometry(0.012, 10, 8);
      const addMarker = (lat: number, lon: number, high: boolean, t0: number) => {
        const g = new T3.Group();
        const p = new T3.Vector3(...toVec(lat, lon, 1.0));
        g.position.copy(p); g.quaternion.setFromUnitVectors(new T3.Vector3(0, 1, 0), p.clone().normalize());
        const col = high ? new T3.Color(1.6, 0.32, 0.14) : new T3.Color(1.35, 0.55, 0.22);
        g.add(new T3.Mesh(dotM, new T3.MeshBasicMaterial({ color: col })));
        const ring = new T3.Mesh(ringGeo, new T3.MeshBasicMaterial({ color: col, transparent: true, side: T3.DoubleSide, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2; g.add(ring);
        const beam = new T3.Mesh(beamGeo, new T3.MeshBasicMaterial({ color: col, transparent: true, depthWrite: false, blending: T3.AdditiveBlending }));
        g.add(beam);
        spin.add(g); markers.push({ g, ring, beam, t0, hot: high });
        if (markers.length > 60) { const m = markers.shift()!; spin.remove(m.g); }
      };
      const now0 = performance.now() / 1000;
      const seed = initial.filter((e) => e.geo).slice(0, 40).reverse();
      seed.forEach((e, i) => addMarker(e.geo!.lat, e.geo!.lon, e.sev === 'high', now0 - 60 + (i * 50) / Math.max(1, seed.length)));
      api.current = { hit: (la, lo, hi) => addMarker(la, lo, hi, performance.now() / 1000) };

      const composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      const bloom = new UnrealBloomPass(new T3.Vector2(1, 1), 0.55, 0.45, 0.55); composer.addPass(bloom);
      composer.addPass(new OutputPass());

      const layout = () => {
        const w = el.clientWidth, h = el.clientHeight;
        renderer.setSize(w, h); composer.setSize(w, h); bloom.setSize(w, h);
        camera.aspect = w / h; camera.updateProjectionMatrix();
        const narrow = w < 900;
        // desktop: a big globe to the right, cropped like a horizon; phone: rising from the bottom
        world.position.set(narrow ? 0 : 0.95, narrow ? -1.15 : -0.12, narrow ? -0.4 : 0.35);
        world.scale.setScalar(1.0);
      };
      layout();
      const ro = new ResizeObserver(layout); ro.observe(el);

      const look = { x: 0, y: 0 };
      const drag = { on: false, x: 0, y: 0, yaw: 0, pitch: 0, vYaw: 0, vPitch: 0, last: -1e9 };
      const onDown = (ev: PointerEvent) => {
        drag.on = true; drag.x = ev.clientX; drag.y = ev.clientY; drag.vYaw = drag.vPitch = 0;
        el.setPointerCapture(ev.pointerId); el.classList.add('dragging');
      };
      const onMove = (ev: PointerEvent) => {
        look.x = ev.clientX / window.innerWidth - 0.5; look.y = ev.clientY / window.innerHeight - 0.5;
        if (!drag.on) return;
        const dx = (ev.clientX - drag.x) * 0.006, dy = (ev.clientY - drag.y) * 0.004;
        drag.x = ev.clientX; drag.y = ev.clientY;
        drag.yaw += dx; drag.pitch = Math.max(-0.9, Math.min(0.9, drag.pitch + dy));
        drag.vYaw = dx; drag.vPitch = dy; drag.last = performance.now();
      };
      const onUp = (ev: PointerEvent) => { drag.on = false; drag.last = performance.now(); el.classList.remove('dragging'); try { el.releasePointerCapture(ev.pointerId); } catch { /* already released */ } };
      el.addEventListener('pointerdown', onDown);
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      let visible = true;
      const io = new IntersectionObserver(([x]) => { visible = x.isIntersecting; if (visible && !raf) raf = requestAnimationFrame(tick); });
      io.observe(el);

      function tick(ms: number) {
        raf = 0; if (disposed || !visible) return;
        const t = ms / 1000;
        // inertia after a flick, then the tilt eases back and the slow spin carries on
        if (!drag.on) {
          drag.yaw += drag.vYaw; drag.pitch += drag.vPitch; drag.vYaw *= 0.94; drag.vPitch *= 0.9;
          if (performance.now() - drag.last > 2500) drag.pitch *= 0.97;
        }
        spin.rotation.y = -0.9 + t * 0.045 + drag.yaw;
        world.rotation.y += ((drag.on ? 0 : look.x * 0.25) - world.rotation.y) * 0.03;
        world.rotation.x += ((0.28 + drag.pitch + (drag.on ? 0 : look.y * 0.12)) - world.rotation.x) * 0.12;
        stars.rotation.y = t * 0.004;
        const sa = t * 0.22; sat.position.set(Math.cos(sa) * orbitR, 0, Math.sin(sa) * orbitR);
        for (const m of markers) {
          const age = t - m.t0;
          const k = (age % 2.6) / 2.6; // rings repeat while the marker is fresh
          const fresh = Math.max(0, 1 - age / 90);
          m.ring.scale.setScalar(1 + k * 3); (m.ring.material as THREE.MeshBasicMaterial).opacity = (1 - k) * (0.12 + 0.6 * fresh);
          const bh = age < 4 ? 0.28 * (1 - age / 4) + 0.02 : 0.02 + 0.05 * fresh;
          m.beam.scale.set(1, bh, 1); (m.beam.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.65 * fresh;
        }
        composer.render();
        raf = requestAnimationFrame(tick);
      }
      raf = requestAnimationFrame(tick);

      cleanup = () => {
        cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); el.removeEventListener('pointerdown', onDown);
        composer.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); api.current = null;
      };
    })().catch(() => setFallback(true));

    return () => { disposed = true; cleanup(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (fallback) return <Planet initial={initial} />;
  return <div ref={host} className="globe3d" role="img" aria-label="Globe: each recent attack rises from the place it came from. Drag to turn it." />;
}
