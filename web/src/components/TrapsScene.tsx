'use client';
import { useEffect, useRef, useState } from 'react';
import type * as THREE from 'three';
import type { TrapEvent } from '@/lib/api';
import { useTrapStream } from '@/lib/stream';
import TrapsLoop from './TrapsLoop';

/**
 * The four trap layers, live in WebGL. Same geometry and camera as the Blender scene (Blender Z-up mapped to
 * three's Y-up). A real attack on a trap makes its frame flash; a high-severity one sends the red trail in and
 * stops it there. Falls back to the rendered loop without WebGL or when less motion is preferred.
 */
const NAMES = ['WEB', 'RPC', 'REDIS', 'SSH'] as const;
const TRAP_TO_FRAME: Record<string, number> = { web: 0, rpc: 1, redis: 2, ssh: 3, telnet: 3 };
const FRAME_LABEL = ['Web bait', 'Ethereum RPC', 'Redis', 'SSH & Telnet'];
const S = 2.0, BZ = 0.17, R = 0.32, DEPTH = 0.36, SPACING = 1.05;

type Api = { attack: (frame: number, high: boolean) => void };

export default function TrapsScene({ counts }: { counts: Record<string, number> }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const [fallback, setFallback] = useState(false);
  const [tip, setTip] = useState<{ x: number; y: number; i: number } | null>(null);

  useTrapStream((e: TrapEvent) => {
    const f = TRAP_TO_FRAME[e.trap];
    if (f !== undefined && e.kind !== 'connect') api.current?.attack(f, e.sev === 'high');
  });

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
      const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js');
      if (disposed) return;

      const renderer = new T3.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.toneMapping = T3.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
      el.appendChild(renderer.domElement);
      const scene = new T3.Scene(); scene.background = new T3.Color('#000000');
      const pmrem = new T3.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.35;

      // Blender (x, y, z) -> three (x, z, -y)
      const B = (x: number, y: number, z: number) => new T3.Vector3(x, z, -y);
      const camera = new T3.PerspectiveCamera(30, 16 / 9, 0.1, 100);
      const camBase = B(-3.1, -5.2, 3.3), target = B(1.7, 0.1, -0.1);
      camera.position.copy(camBase); camera.lookAt(target);

      const loader = new T3.TextureLoader();
      const digits = loader.load('/tex/digits.png');
      digits.wrapS = digits.wrapT = T3.RepeatWrapping; digits.colorSpace = T3.SRGBColorSpace;

      const rrect = (w: number, h: number, r: number, n = 10) => {
        const pts: [number, number][] = [];
        for (const [cx, cy, a0] of [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 90], [-w / 2 + r, -h / 2 + r, 180], [w / 2 - r, -h / 2 + r, 270]] as const)
          for (let k = 0; k <= n; k++) { const a = ((a0 + (90 * k) / n) * Math.PI) / 180; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
        return pts;
      };
      const shapeOf = (pts: [number, number][]) => { const s = new T3.Shape(); s.moveTo(...pts[0]); for (const p of pts.slice(1)) s.lineTo(...p); s.closePath(); return s; };

      const bezelMat = new T3.MeshStandardMaterial({ color: '#0a0b0e', metalness: 0.85, roughness: 0.32 });
      const outer = rrect(S, S, R), inner = rrect(S - 2 * BZ, S - 2 * BZ, R - BZ * 0.7);
      const ring = shapeOf(outer); ring.holes.push(new T3.Path(inner.map(([x, y]) => new T3.Vector2(x, y)).reverse()));
      const frameGeo = new T3.ExtrudeGeometry(ring, { depth: DEPTH - 0.05, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 3, curveSegments: 6 });
      frameGeo.translate(0, 0, -(DEPTH - 0.05) / 2);
      const screenGeo = new T3.ShapeGeometry(shapeOf(rrect(S - 2 * BZ + 0.02, S - 2 * BZ + 0.02, R - BZ * 0.7)));
      // UVs for the screen: ShapeGeometry gives raw x/y, so normalise to 0..1
      const uv = screenGeo.attributes.uv; const half = (S - 2 * BZ + 0.02) / 2;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + half) / (2 * half), (uv.getY(i) + half) / (2 * half));
      const rimCurve = new T3.CatmullRomCurve3(inner.map(([x, y]) => new T3.Vector3(x, y, -0.17)), true, 'centripetal');
      const rimGeo = new T3.TubeGeometry(rimCurve, 160, 0.011, 6, true);

      const screenShader = (color: THREE.Color, strength: number, speed: number, offset: number) => new T3.ShaderMaterial({
        transparent: true, depthWrite: false, side: T3.DoubleSide,
        uniforms: { tex: { value: digits }, time: { value: 0 }, color: { value: color }, strength: { value: strength }, flash: { value: 0 }, speed: { value: speed }, offset: { value: offset } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform sampler2D tex; uniform float time, strength, flash, speed, offset; uniform vec3 color; varying vec2 vUv;
          void main(){
            float d = texture2D(tex, vec2(vUv.x * 0.9 + offset, vUv.y * 0.9 + time * speed)).r;
            float glow = (1.15 - vUv.y) * 0.35;
            vec3 c = color * (d * strength + glow * 0.6 + flash * 1.6);
            float a = clamp(0.55 + d * 0.45 + flash * 0.3, 0.0, 0.95);
            gl_FragColor = vec4(c, a);
          }`,
      });

      const ORANGE = new T3.Color(1.0, 0.33, 0.05), ALERT = new T3.Color(1.0, 0.12, 0.04);
      const group = new T3.Group(); scene.add(group);
      const frames: { obj: THREE.Group; screen: THREE.ShaderMaterial; rim: THREE.MeshBasicMaterial; base: number; flash: number; baseColor: THREE.Color }[] = [];
      NAMES.forEach((name, i) => {
        const g = new T3.Group();
        const alert = name === 'WEB';
        const frame = new T3.Mesh(frameGeo, bezelMat); g.add(frame);
        const screenMat = screenShader(alert ? ALERT : ORANGE, alert ? 2.6 : 1.7, i % 2 ? 0.12 : 0.08, i * 0.29);
        g.add(new T3.Mesh(screenGeo, screenMat));
        const rimMat = new T3.MeshBasicMaterial({ color: (alert ? ALERT : ORANGE).clone().multiplyScalar(alert ? 3 : 1.8) });
        g.add(new T3.Mesh(rimGeo, rimMat));
        // label on the top of the bezel
        const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d')!;
        x.fillStyle = '#ffffff'; x.font = '600 84px "Chakra Petch", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(name, 256, 68);
        const lt = new T3.CanvasTexture(c); lt.colorSpace = T3.SRGBColorSpace;
        // kept below the bloom threshold so the letters stay crisp instead of glowing into a blob
        const label = new T3.Mesh(new T3.PlaneGeometry(1.1, 0.275), new T3.MeshBasicMaterial({ map: lt, transparent: true, color: new T3.Color(0.16, 0.16, 0.16) }));
        label.position.set(0, S / 2 + 0.03, 0); label.rotation.x = -Math.PI / 2; g.add(label);
        // stand it up facing along -X (as in Blender), recede along +X
        g.rotation.y = -Math.PI / 2; g.position.copy(B(i * SPACING, 0, 0));
        group.add(g);
        frames.push({ obj: g, screen: screenMat, rim: rimMat, base: g.position.y, flash: 0, baseColor: rimMat.color.clone() });
      });

      // background: a dim wall of data behind the row
      const wallMat = new T3.ShaderMaterial({
        transparent: true, depthWrite: false, uniforms: { tex: { value: digits }, time: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform sampler2D tex; uniform float time; varying vec2 vUv;
          void main(){ float d = texture2D(tex, vec2(vUv.x * 7.0, vUv.y * 4.0 + time * 0.02)).r; float f = 1.0 - smoothstep(0.2, 0.75, distance(vUv, vec2(0.5)));
            gl_FragColor = vec4(vec3(1.0, 0.35, 0.08) * d * f * 0.55, d * f); }`,
      });
      const wall = new T3.Mesh(new T3.PlaneGeometry(24, 14), wallMat);
      wall.position.copy(target.clone().add(target.clone().sub(camBase).normalize().multiplyScalar(9))); wall.lookAt(camBase); scene.add(wall);

      // light for the metal
      scene.add(new T3.AmbientLight('#ffffff', 0.05));
      const key = new T3.DirectionalLight('#cfdcff', 1.4); key.position.copy(B(1.5, -1.5, 4.5)); scene.add(key);
      const rimL = new T3.DirectionalLight('#ffb37a', 1.1); rimL.position.copy(B(-3, 3, 2.5)); scene.add(rimL);
      const glowL = new T3.PointLight('#ff3a10', 6, 3, 2); scene.add(glowL);

      // the intruder: a hot dot and a trail; idle in the WEB frame, re-launched by live high-severity attacks
      const dot = new T3.Mesh(new T3.SphereGeometry(0.07, 24, 16), new T3.MeshBasicMaterial({ color: new T3.Color(4, 0.5, 0.2) }));
      scene.add(dot);
      const trailMat = new T3.ShaderMaterial({
        transparent: true, depthWrite: false, blending: T3.AdditiveBlending, uniforms: { head: { value: 1 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float head; varying vec2 vUv;
          void main(){ float t = vUv.x; if (t > head) discard; float a = smoothstep(head - 0.9, head, t); gl_FragColor = vec4(vec3(1.0, 0.25, 0.08) * (0.6 + 2.0 * a), a); }`,
      });
      const trail = new T3.Mesh(new T3.BufferGeometry(), trailMat); scene.add(trail);
      const START = B(6.5, -0.9, 1.2);
      const pathTo = (f: number) => {
        const end = B(f * SPACING + 0.12, 0.18, -0.12);
        return new T3.CatmullRomCurve3([START, B(3.4, -0.25, 0.3).lerp(end, 0.2), B(f * SPACING + 1.6, 0.05, 0.05), end]);
      };
      let shot = { frame: 0, t0: -10, path: pathTo(0) };
      const launch = (f: number, now: number) => {
        shot = { frame: f, t0: now, path: pathTo(f) };
        trail.geometry.dispose(); trail.geometry = new T3.TubeGeometry(shot.path, 80, 0.014, 6, false);
      };
      launch(0, -10);

      api.current = {
        attack: (f, high) => {
          frames[f].flash = 1;
          if (high) launch(f, performance.now() / 1000);
        },
      };

      const composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      const bloom = new UnrealBloomPass(new T3.Vector2(1, 1), 0.85, 0.55, 0.18); composer.addPass(bloom);
      composer.addPass(new OutputPass());

      const size = () => {
        const w = el.clientWidth, h = el.clientHeight;
        renderer.setSize(w, h); composer.setSize(w, h); bloom.setSize(w, h);
        camera.aspect = w / h;
        // keep Blender's 40 mm horizontal field of view
        const hfov = 2 * Math.atan(18 / 40); camera.fov = (2 * Math.atan(Math.tan(hfov / 2) / camera.aspect) * 180) / Math.PI;
        camera.updateProjectionMatrix();
      };
      size();
      const ro = new ResizeObserver(size); ro.observe(el);

      // pointer: gentle parallax, and hover to identify a frame
      const ray = new T3.Raycaster(), mouse = new T3.Vector2(), look = { x: 0, y: 0 };
      let hover = -1;
      const onMove = (ev: PointerEvent) => {
        const r = el.getBoundingClientRect();
        mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
        look.x = mouse.x; look.y = mouse.y;
        ray.setFromCamera(mouse, camera);
        const hit = ray.intersectObjects(frames.map((f) => f.obj), true)[0];
        const i = hit ? frames.findIndex((f) => f.obj === hit.object.parent) : -1;
        hover = i;
        setTip(i >= 0 ? { x: ev.clientX - r.left, y: ev.clientY - r.top, i } : null);
      };
      const onLeave = () => { hover = -1; look.x = look.y = 0; setTip(null); };
      el.addEventListener('pointermove', onMove); el.addEventListener('pointerleave', onLeave);

      // only render while on screen
      let visible = true;
      const io = new IntersectionObserver(([x]) => { visible = x.isIntersecting; if (visible && !raf) raf = requestAnimationFrame(tick); }, { threshold: 0 });
      io.observe(el);

      const cam = camBase.clone();
      function tick(ms: number) {
        raf = 0; if (disposed || !visible) return;
        const t = ms / 1000;
        frames.forEach((f, i) => {
          f.obj.position.y = f.base + 0.045 * Math.sin(t * (Math.PI * 2 / 4) + i * 1.3);
          f.screen.uniforms.time.value = t; f.flash *= 0.95;
          const lit = Math.max(f.flash, hover === i ? 0.45 : 0);
          f.screen.uniforms.flash.value = lit;
          f.rim.color.copy(f.baseColor).multiplyScalar(1 + lit * 2.5);
        });
        wallMat.uniforms.time.value = t;
        // trail head travels for 0.9 s, then the dot sits in the frame and pulses
        const k = Math.min(1, (t - shot.t0) / 0.9);
        trailMat.uniforms.head.value = k;
        const p = shot.path.getPoint(k), f = frames[shot.frame];
        dot.position.copy(p).add(new T3.Vector3(0, f.obj.position.y - f.base, 0));
        const pulse = 0.5 + 0.5 * Math.sin(t * Math.PI);
        dot.scale.setScalar(1 + pulse * 0.25);
        glowL.position.copy(dot.position).add(new T3.Vector3(-0.12, 0, 0)); glowL.intensity = 3 + pulse * 5;
        cam.copy(camBase).add(new T3.Vector3(look.x * 0.35, look.y * 0.22, 0));
        camera.position.lerp(cam, 0.05); camera.lookAt(target);
        composer.render();
        raf = requestAnimationFrame(tick);
      }
      raf = requestAnimationFrame(tick);

      cleanup = () => {
        cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
        el.removeEventListener('pointermove', onMove); el.removeEventListener('pointerleave', onLeave);
        composer.dispose(); renderer.dispose(); pmrem.dispose(); el.removeChild(renderer.domElement);
        api.current = null;
      };
    })().catch(() => setFallback(true));

    return () => { disposed = true; cleanup(); };
  }, []);

  if (fallback) return <TrapsLoop />;
  return (
    <div ref={host} className="traps-gl" role="img" aria-label="The four decoy layers in 3D. Frames flash when their trap is attacked.">
      {tip && (
        <div className="gl-tip" style={{ left: tip.x, top: tip.y }}>
          <b>{FRAME_LABEL[tip.i]}</b>
          <span>{(tip.i === 3 ? (counts.ssh ?? 0) + (counts.telnet ?? 0) : counts[['web', 'rpc', 'redis'][tip.i]] ?? 0).toLocaleString('en-US')} sessions today</span>
        </div>
      )}
      <div className="gl-hint">Live: a frame flashes when its trap is hit</div>
    </div>
  );
}
