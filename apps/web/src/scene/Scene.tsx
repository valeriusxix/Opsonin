import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls, PerformanceMonitor, Environment, Lightformer } from "@react-three/drei";
import { EffectComposer, Bloom, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { useStore } from "../store.ts";
import { Fleet } from "./Fleet.tsx";

type OrbitImpl = { target: THREE.Vector3; update(): void; saveState(): void; reset(): void };
const coarse = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;

/** Soft white spotlight pooled on the floor under the fleet (the reference's halo). */
function useSpotTexture() {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, "rgba(255,255,255,0.55)");
    grad.addColorStop(0.35, "rgba(255,255,255,0.18)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
}

function Stage({ cols, rows, spacing }: { cols: number; rows: number; spacing: number }) {
  const w = (cols - 1) * spacing, d = (rows - 1) * spacing;
  const spot = useSpotTexture();
  const shelves = useMemo(() => {
    const out: Array<[number, number]> = [];
    for (let cx = 0; cx < cols - 1; cx++)
      for (let cz = 0; cz < rows - 1; cz++) {
        if ((cx * 7 + cz * 3) % 9 === 0) continue; // open bays
        out.push([cx * spacing - w / 2 + spacing / 2, cz * spacing - d / 2 + spacing / 2]);
      }
    return out;
  }, [cols, rows, spacing, w, d]);
  const shelfRef = useRef<THREE.InstancedMesh>(null!);
  useEffect(() => {
    const o = new THREE.Object3D();
    shelves.forEach(([x, z], i) => { o.position.set(x, 0.3, z); o.updateMatrix(); shelfRef.current.setMatrixAt(i, o.matrix); });
    shelfRef.current.instanceMatrix.needsUpdate = true;
  }, [shelves]);
  const lines = useMemo(() => {
    const pts: number[] = [];
    for (let i = 0; i < cols; i++) { const x = i * spacing - w / 2; pts.push(x, 0.012, -d / 2, x, 0.012, d / 2); }
    for (let j = 0; j < rows; j++) { const z = j * spacing - d / 2; pts.push(-w / 2, 0.012, z, w / 2, 0.012, z); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [cols, rows, spacing, w, d]);
  const orbit = useMemo(() => {
    const r = Math.hypot(w, d) * 0.58;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 160; i++) { const a = (i / 160) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, 0.02, Math.sin(a) * r)); }
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(g, new THREE.LineDashedMaterial({ color: "#6d737b", dashSize: 0.9, gapSize: 0.7, transparent: true, opacity: 0.8 }));
    line.computeLineDistances();
    return line;
  }, [w, d]);
  const span = Math.max(w, d);
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.01}>
        <planeGeometry args={[600, 600]} />
        <meshStandardMaterial color="#030304" roughness={0.6} metalness={0.4} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.004}>
        <planeGeometry args={[span * 1.5, span * 1.5]} />
        <meshBasicMaterial map={spot} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <primitive object={orbit} />
      <lineSegments geometry={lines}>
        <lineBasicMaterial color="#26292e" />
      </lineSegments>
      <instancedMesh ref={shelfRef} args={[undefined, undefined, shelves.length]}>
        <boxGeometry args={[spacing * 0.5, 0.6, spacing * 0.5]} />
        <meshStandardMaterial color="#101114" roughness={0.38} metalness={0.75} />
      </instancedMesh>
    </group>
  );
}

/** The sentinel: a chrome obelisk with a white core, where antibodies launch from. */
function Tower({ at }: { at: THREE.Vector3 }) {
  return (
    <group position={[at.x, 0, at.z]}>
      <mesh position-y={at.y / 2}>
        <cylinderGeometry args={[0.16, 0.42, at.y, 6]} />
        <meshStandardMaterial color="#c9ced6" metalness={1} roughness={0.18} />
      </mesh>
      <mesh position-y={at.y + 0.2}>
        <octahedronGeometry args={[0.6, 0]} />
        <meshBasicMaterial color={new THREE.Color("#ffffff").multiplyScalar(2.2)} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Procedural studio lighting for chrome reflections (no HDR download, works offline). */
function Studio() {
  return (
    <Environment resolution={128} frames={1}>
      <Lightformer form="rect" intensity={3} position={[0, 8, -6]} scale={[14, 3, 1]} />
      <Lightformer form="rect" intensity={1.4} position={[-9, 4, 3]} rotation-y={Math.PI / 2} scale={[10, 2, 1]} />
      <Lightformer form="rect" intensity={1.4} position={[9, 4, 3]} rotation-y={-Math.PI / 2} scale={[10, 2, 1]} />
      <Lightformer form="ring" intensity={2} position={[0, 12, 0]} rotation-x={Math.PI / 2} scale={6} />
    </Environment>
  );
}

function CameraRig({ w, d, controls }: { w: number; d: number; controls: React.RefObject<OrbitImpl | null> }) {
  const { camera, size, scene } = useThree();
  useEffect(() => {
    // Fit the fleet into the screen area left free by the hero title and the HUD.
    const mobile = size.width < 768;
    const top = mobile ? 150 : 250;
    const visW = mobile ? size.width : size.width - 396;
    const visH = mobile ? size.height * 0.64 - top : size.height - top - 196;
    const cam = camera as THREE.PerspectiveCamera;
    const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const el = THREE.MathUtils.degToRad(mobile ? 60 : 44);
    const portrait = visH > visW * 1.1;
    const across = portrait ? d : w, along = portrait ? w : d;
    const needW = ((across + 3) * size.height) / (2 * t * Math.max(120, visW));
    const needD = ((along * Math.sin(el) + 4) * size.height) / (2 * t * Math.max(120, visH));
    const D = Math.max(needW, needD) * (mobile ? 1.02 : 1.14);
    if (portrait) camera.position.set(D * Math.cos(el), D * Math.sin(el), 0);
    else camera.position.set(0, D * Math.sin(el), D * Math.cos(el));
    camera.lookAt(0, 0, 0);
    // Fog scales with the fitted distance so a far camera (phones) does not drown the fleet.
    if (scene.fog instanceof THREE.Fog) { scene.fog.near = D * 1.1; scene.fog.far = D * 2.6; }
    const visCx = visW / 2, visCy = top + visH / 2;
    cam.setViewOffset(size.width, size.height, size.width / 2 - visCx, size.height / 2 - visCy, size.width, size.height);
    cam.updateProjectionMatrix();
    controls.current?.target.set(0, 0, 0);
    controls.current?.update();
    controls.current?.saveState();
  }, [camera, scene, size.width, size.height, w, d, controls]);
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
  const tower = useMemo(() => new THREE.Vector3(0, 4.6, -d / 2 - 3.5), [d]);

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
        camera={{ fov: 38, near: 0.5, far: 400, position: [0, 30, 34] }}
        onPointerMissed={() => set({ selected: null })}
        onCreated={({ gl }) => {
          gl.setClearColor("#000000");
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.domElement.addEventListener("webglcontextlost", (e) => { e.preventDefault(); setLost(true); });
          gl.domElement.addEventListener("webglcontextrestored", () => setLost(false));
        }}
      >
        <fog attach="fog" args={["#000000", 50, 120]} />
        <ambientLight intensity={0.15} />
        <directionalLight position={[-10, 26, 12]} intensity={1.2} />
        <Studio />
        <PerformanceMonitor onDecline={() => set({ lowPower: true })} flipflops={2} />
        <CameraRig w={w} d={d} controls={controls} />
        <Stage cols={cols} rows={rows} spacing={spacing} />
        <Tower at={tower} />
        <Fleet tower={tower} reduced={reduced || lowPower} />
        <OrbitControls ref={controls as any} enableDamping dampingFactor={0.08} enablePan={false} maxPolarAngle={1.32} minDistance={12} maxDistance={110} />
        {!lowPower && (
          <EffectComposer multisampling={0}>
            <Bloom intensity={0.7} luminanceThreshold={0.92} luminanceSmoothing={0.15} mipmapBlur />
            <Vignette offset={0.2} darkness={0.85} />
          </EffectComposer>
        )}
      </Canvas>
      {lost && (
        <div className="absolute inset-0 grid place-items-center bg-black/80 p-6 text-center">
          <div>
            <p className="mb-4 text-sm text-chrome">The graphics context was lost (common on phones under memory pressure).</p>
            <button type="button" className="pill pill-solid" onClick={() => location.reload()}>Reload the 3D view</button>
          </div>
        </div>
      )}
    </div>
  );
}
