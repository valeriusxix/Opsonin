import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls, PerformanceMonitor } from "@react-three/drei";
import { EffectComposer, Bloom, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
type OrbitImpl = { target: THREE.Vector3; update(): void; saveState(): void; reset(): void };
import { useStore } from "../store.ts";
import { Fleet } from "./Fleet.tsx";

const coarse = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;

function Floor({ cols, rows, spacing }: { cols: number; rows: number; spacing: number }) {
  const w = (cols - 1) * spacing, d = (rows - 1) * spacing;
  const shelves = useMemo(() => {
    const out: Array<[number, number]> = [];
    for (let cx = 0; cx < cols - 1; cx++)
      for (let cz = 0; cz < rows - 1; cz++) {
        if ((cx * 7 + cz * 3) % 9 === 0) continue; // a few open bays
        out.push([cx * spacing - w / 2 + spacing / 2, cz * spacing - d / 2 + spacing / 2]);
      }
    return out;
  }, [cols, rows, spacing, w, d]);
  const shelfRef = useRef<THREE.InstancedMesh>(null!);
  useEffect(() => {
    const o = new THREE.Object3D();
    shelves.forEach(([x, z], i) => { o.position.set(x, 0.55, z); o.updateMatrix(); shelfRef.current.setMatrixAt(i, o.matrix); });
    shelfRef.current.instanceMatrix.needsUpdate = true;
  }, [shelves]);
  const lines = useMemo(() => {
    const pts: number[] = [];
    for (let i = 0; i < cols; i++) { const x = i * spacing - w / 2; pts.push(x, 0.01, -d / 2, x, 0.01, d / 2); }
    for (let j = 0; j < rows; j++) { const z = j * spacing - d / 2; pts.push(-w / 2, 0.01, z, w / 2, 0.01, z); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [cols, rows, spacing, w, d]);
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.01}>
        <planeGeometry args={[w + 14, d + 14]} />
        <meshStandardMaterial color="#0e141b" roughness={0.95} metalness={0.1} />
      </mesh>
      <lineSegments geometry={lines}>
        <lineBasicMaterial color="#243648" />
      </lineSegments>
      <instancedMesh ref={shelfRef} args={[undefined, undefined, shelves.length]}>
        <boxGeometry args={[spacing * 0.62, 1.1, spacing * 0.62]} />
        <meshStandardMaterial color="#1d2834" roughness={0.75} metalness={0.35} />
      </instancedMesh>
    </group>
  );
}

function Tower({ at }: { at: THREE.Vector3 }) {
  return (
    <group position={[at.x, 0, at.z]}>
      <mesh position-y={at.y / 2}>
        <cylinderGeometry args={[0.18, 0.35, at.y, 12]} />
        <meshStandardMaterial color="#1a2430" metalness={0.7} roughness={0.4} />
      </mesh>
      <mesh position-y={at.y}>
        <icosahedronGeometry args={[0.55, 1]} />
        <meshBasicMaterial color={new THREE.Color("#c8fff0").multiplyScalar(2)} toneMapped={false} />
      </mesh>
    </group>
  );
}

function CameraRig({ w, d, controls }: { w: number; d: number; controls: React.RefObject<OrbitImpl | null> }) {
  const { camera, size } = useThree();
  useEffect(() => {
    // Fit the fleet into the part of the screen that is NOT covered by the HUD.
    const mobile = size.width < 768;
    const header = mobile ? 118 : 90;
    const visW = mobile ? size.width : size.width - 404;
    const visH = mobile ? size.height * 0.66 - header : size.height - header;
    const cam = camera as THREE.PerspectiveCamera;
    const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const el = THREE.MathUtils.degToRad(mobile ? 62 : 50);
    // Portrait: look along the x axis so the warehouse's long side runs down the screen.
    const portrait = visH > visW * 1.1;
    const across = portrait ? d : w, along = portrait ? w : d;
    const needW = ((across + 3) * size.height) / (2 * t * Math.max(120, visW));
    const needD = ((along * Math.sin(el) + 3) * size.height) / (2 * t * Math.max(120, visH));
    const D = Math.max(needW, needD) * 1.02;
    if (portrait) camera.position.set(D * Math.cos(el), D * Math.sin(el), 0);
    else camera.position.set(0, D * Math.sin(el), D * Math.cos(el));
    camera.lookAt(0, 0, 0);
    // Shift the projection so the fleet's centre sits in the centre of the visible area.
    const visCx = visW / 2, visCy = header + visH / 2;
    cam.setViewOffset(size.width, size.height, size.width / 2 - visCx, size.height / 2 - visCy, size.width, size.height);
    cam.updateProjectionMatrix();
    controls.current?.target.set(0, 0, 0);
    controls.current?.update();
    controls.current?.saveState();
  }, [camera, size.width, size.height, w, d, controls]);
  return null;
}

export default function Scene() {
  const fleet = useStore((s) => s.fleet);
  const lowPower = useStore((s) => s.lowPower);
  const set = useStore((s) => s.set);
  const [lost, setLost] = useState(false);
  const controls = useRef<OrbitImpl | null>(null);
  const lastTap = useRef(0);
  const reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  const cols = fleet?.cols ?? 12, rows = fleet?.rows ?? 8, spacing = fleet?.spacing ?? 4;
  const w = (cols - 1) * spacing, d = (rows - 1) * spacing;
  const tower = useMemo(() => new THREE.Vector3(0, 6.5, -d / 2 - 3.5), [d]);

  const onPointerUp = () => {
    const now = performance.now();
    if (now - lastTap.current < 300) controls.current?.reset();
    lastTap.current = now;
  };

  return (
    <div className="absolute inset-0" onPointerUp={onPointerUp} aria-label="3D view of the robot fleet. Robot states are listed in the panel." role="img">
      <Canvas
        dpr={coarse ? [1, 1.5] : [1, 2]}
        gl={{ antialias: !lowPower, powerPreference: "high-performance" }}
        camera={{ fov: 42, near: 0.5, far: 400, position: [0, 30, 34] }}
        onPointerMissed={() => set({ selected: null })}
        onCreated={({ gl }) => {
          gl.setClearColor("#07090c");
          gl.domElement.addEventListener("webglcontextlost", (e) => { e.preventDefault(); setLost(true); });
          gl.domElement.addEventListener("webglcontextrestored", () => setLost(false));
        }}
      >
        <fog attach="fog" args={["#07090c", 45, 110]} />
        <ambientLight intensity={0.5} />
        <directionalLight position={[12, 24, 10]} intensity={1.5} />
        <hemisphereLight args={["#7fb8ff", "#05070a", 0.35]} />
        <PerformanceMonitor onDecline={() => set({ lowPower: true })} flipflops={2} />
        <CameraRig w={w} d={d} controls={controls} />
        <Floor cols={cols} rows={rows} spacing={spacing} />
        <Tower at={tower} />
        <Fleet tower={tower} reduced={reduced || lowPower} />
        <OrbitControls ref={controls as any} enableDamping dampingFactor={0.08} enablePan={false} maxPolarAngle={1.32} minDistance={12} maxDistance={95} />
        {!lowPower && (
          <EffectComposer multisampling={0}>
            <Bloom intensity={0.85} luminanceThreshold={0.95} luminanceSmoothing={0.2} mipmapBlur />
            <Vignette offset={0.25} darkness={0.75} />
          </EffectComposer>
        )}
      </Canvas>
      {lost && (
        <div className="absolute inset-0 grid place-items-center bg-black/70 p-6 text-center">
          <div>
            <p className="mb-4 text-sm text-slate-200">The graphics context was lost (common on phones under memory pressure).</p>
            <button className="btn btn-primary" onClick={() => location.reload()}>Reload the 3D view</button>
          </div>
        </div>
      )}
    </div>
  );
}
