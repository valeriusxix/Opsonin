import { useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { frame, useStore } from "../store.ts";
import { ST } from "../config.ts";
import { membraneMaterial } from "./shaders.ts";

const MAX = 300;
const MAX_PARTICLES = 360;
// Brand palette: chrome/white healthy, ember infection (the only warm colour), ice membrane.
const C = {
  healthy: new THREE.Color("#eef2f7").multiplyScalar(1.15),
  dormant: new THREE.Color("#ffb26b").multiplyScalar(1.2),
  active: new THREE.Color("#ff6a2b"),
  pending: new THREE.Color("#cdefff").multiplyScalar(2.4),
  quarantined: new THREE.Color("#cdefff").multiplyScalar(0.85),
  lost: new THREE.Color("#2a2d31"),
  bodyHealthy: new THREE.Color("#b9bec6"),
  bodyLost: new THREE.Color("#26282c"),
  antibody: new THREE.Color("#e6f7ff").multiplyScalar(3),
};

export function Fleet({ tower, reduced }: { tower: THREE.Vector3; reduced: boolean }) {
  const body = useRef<THREE.InstancedMesh>(null!);
  const ring = useRef<THREE.InstancedMesh>(null!);
  const lens = useRef<THREE.InstancedMesh>(null!);
  const shell = useRef<THREE.InstancedMesh>(null!);
  const pulse = useRef<THREE.InstancedMesh>(null!);
  const parts = useRef<THREE.InstancedMesh>(null!);
  const sel = useRef<THREE.Mesh>(null!);
  const select = useStore((s) => s.set);

  const geo = useMemo(() => {
    const b = new THREE.CylinderGeometry(0.42, 0.5, 0.5, 20);
    b.translate(0, 0.25, 0);
    const r = new THREE.TorusGeometry(0.36, 0.07, 8, 28);
    r.rotateX(Math.PI / 2);
    r.translate(0, 0.56, 0);
    const l = new THREE.BoxGeometry(0.22, 0.12, 0.08);
    l.translate(0, 0.32, 0.47);
    const s = new THREE.SphereGeometry(1, 24, 16);
    const p = new THREE.RingGeometry(0.92, 1, 40);
    p.rotateX(-Math.PI / 2);
    const a = new THREE.SphereGeometry(0.08, 6, 6);
    const selRing = new THREE.RingGeometry(0.75, 0.85, 40);
    selRing.rotateX(-Math.PI / 2);
    return { b, r, l, s, p, a, selRing };
  }, []);

  const mats = useMemo(() => ({
    body: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.22, metalness: 0.95, envMapIntensity: 1.2 }),
    glow: new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false }),
    pulse: new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    shell: membraneMaterial(),
    sel: new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false }),
  }), []);

  const shellAttrs = useMemo(() => {
    const pending = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    const phase = new THREE.InstancedBufferAttribute(Float32Array.from({ length: MAX }, () => Math.random() * 6.28), 1);
    geo.s.setAttribute("aPending", pending);
    geo.s.setAttribute("aPhase", phase);
    return { pending };
  }, [geo]);

  const tmp = useMemo(() => ({ o: new THREE.Object3D(), c: new THREE.Color(), v: new THREE.Vector3(), w: new THREE.Vector3(), m: new THREE.Vector3() }), []);

  useFrame(({ clock }) => {
    const n = Math.min(frame.n, MAX);
    const now = performance.now();
    const k = Math.min(1, (now - frame.at) / frame.dt);
    const { o, c } = tmp;
    const t = clock.elapsedTime;
    (mats.shell.uniforms.uTime as { value: number }).value = t;
    const selected = useStore.getState().selected;
    let shellCount = 0, pulseCount = 0;

    for (let i = 0; i < n; i++) {
      const s = frame.state[i]!;
      const x = frame.prevPos[i * 2]! + ((frame.pos[i * 2] ?? 0) - frame.prevPos[i * 2]!) * k;
      const z = frame.prevPos[i * 2 + 1]! + ((frame.pos[i * 2 + 1] ?? 0) - frame.prevPos[i * 2 + 1]!) * k;
      const age = (now - frame.since[i]!) / 1000;

      o.position.set(x, 0, z);
      o.rotation.set(s === ST.Lost ? 1.15 : 0, frame.yaw[i] ?? 0, 0);
      o.scale.setScalar(1);
      if (s === ST.Lost) o.position.y = 0.2;
      o.updateMatrix();
      body.current.setMatrixAt(i, o.matrix);
      lens.current.setMatrixAt(i, o.matrix);
      ring.current.setMatrixAt(i, o.matrix);

      body.current.setColorAt(i, s === ST.Lost ? C.bodyLost : C.bodyHealthy);
      if (s === ST.Healthy) c.copy(C.healthy);
      else if (s === ST.Incubating) c.copy(C.dormant);
      else if (s === ST.Active) c.copy(C.active).multiplyScalar(reduced ? 2.4 : 1.8 + 1.4 * (0.5 + 0.5 * Math.sin(t * 9 + i)));
      else if (s === ST.Pending) c.copy(C.pending);
      else if (s === ST.Quarantined) c.copy(C.quarantined);
      else c.copy(C.lost);
      ring.current.setColorAt(i, c);
      lens.current.setColorAt(i, s === ST.Active ? C.active : s === ST.Lost ? C.lost : s >= ST.Pending ? C.quarantined : C.healthy);

      // membrane shell closes over pending / quarantined robots
      if (s === ST.Pending || s === ST.Quarantined) {
        const close = s === ST.Pending ? Math.min(1, age / 0.7) : 1;
        const e = reduced ? 1 : 1 - Math.pow(1 - close, 3);
        o.position.set(x, 0.45, z);
        o.rotation.set(0, 0, 0);
        o.scale.set(0.95 * e, 0.85 * e, 0.95 * e);
        o.updateMatrix();
        shell.current.setMatrixAt(shellCount, o.matrix);
        shellAttrs.pending.setX(shellCount, s === ST.Pending ? 1 : 0);
        shellCount++;
      }

      // infection pulse on the floor (proximity channel radius ≈ 3.2 m)
      if (s === ST.Active && !reduced) {
        const ph = ((t + i * 0.37) % 1.4) / 1.4;
        o.position.set(x, 0.03, z);
        o.rotation.set(0, 0, 0);
        o.scale.setScalar(0.6 + ph * 3.0);
        o.updateMatrix();
        pulse.current.setMatrixAt(pulseCount, o.matrix);
        pulse.current.setColorAt(pulseCount, c.copy(C.active).multiplyScalar(1.6 * (1 - ph)));
        pulseCount++;
      }

      if (i === selected) {
        sel.current.visible = true;
        sel.current.position.set(x, 0.04, z);
        (sel.current.material as THREE.MeshBasicMaterial).color.setScalar(1.5 + 0.5 * Math.sin(t * 4));
      }
    }
    if (selected === null || selected >= n) sel.current.visible = false;

    // antibody particles: tower -> robot along an arc
    let pc = 0;
    if (!reduced) {
      const keep: typeof frame.antibodies = [];
      for (const ab of frame.antibodies) {
        const r = ab.robot;
        if (r >= n) continue;
        let alive = false;
        for (let j = 0; j < 6 && pc < MAX_PARTICLES; j++) {
          const u = (now - ab.at - j * 70) / 900;
          if (u > 1) continue;
          alive = true;
          if (u < 0) continue;
          const tx = frame.pos[r * 2]!, tz = frame.pos[r * 2 + 1]!;
          tmp.v.copy(tower);
          tmp.w.set(tx, 0.6, tz);
          tmp.m.lerpVectors(tmp.v, tmp.w, 0.5).setY(tower.y + 3);
          const a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, cc = u * u;
          o.position.set(tmp.v.x * a + tmp.m.x * b + tmp.w.x * cc, tmp.v.y * a + tmp.m.y * b + tmp.w.y * cc, tmp.v.z * a + tmp.m.z * b + tmp.w.z * cc);
          o.rotation.set(0, 0, 0);
          o.scale.setScalar(1.3 - u * 0.5);
          o.updateMatrix();
          parts.current.setMatrixAt(pc, o.matrix);
          parts.current.setColorAt(pc, C.antibody);
          pc++;
        }
        if (alive) keep.push(ab);
      }
      frame.antibodies = keep;
    }

    for (const m of [body, ring, lens]) {
      m.current.count = n;
      m.current.instanceMatrix.needsUpdate = true;
      if (m.current.instanceColor) m.current.instanceColor.needsUpdate = true;
    }
    shell.current.count = shellCount;
    shell.current.instanceMatrix.needsUpdate = true;
    shellAttrs.pending.needsUpdate = true;
    pulse.current.count = pulseCount;
    pulse.current.instanceMatrix.needsUpdate = true;
    if (pulse.current.instanceColor) pulse.current.instanceColor.needsUpdate = true;
    parts.current.count = pc;
    parts.current.instanceMatrix.needsUpdate = true;
    if (parts.current.instanceColor) parts.current.instanceColor.needsUpdate = true;
  });

  const onPick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6 || e.instanceId === undefined) return;
    e.stopPropagation();
    select({ selected: e.instanceId, sheet: useStore.getState().sheet === "peek" ? "half" : useStore.getState().sheet });
  };

  return (
    <group>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: three.js mesh, not a DOM element; the HUD is the accessible path */}
      <instancedMesh ref={body} args={[geo.b, mats.body, MAX]} onClick={onPick} frustumCulled={false} />
      <instancedMesh ref={ring} args={[geo.r, mats.glow, MAX]} frustumCulled={false} />
      <instancedMesh ref={lens} args={[geo.l, mats.glow, MAX]} frustumCulled={false} />
      <instancedMesh ref={shell} args={[geo.s, mats.shell, MAX]} frustumCulled={false} renderOrder={2} />
      <instancedMesh ref={pulse} args={[geo.p, mats.pulse, MAX]} frustumCulled={false} renderOrder={1} />
      <instancedMesh ref={parts} args={[geo.a, mats.glow, MAX_PARTICLES]} frustumCulled={false} />
      <mesh ref={sel} geometry={geo.selRing} material={mats.sel} visible={false} />
    </group>
  );
}
