import * as THREE from "three";

/** Membrane shell: fresnel rim, slow breathing; brighter and faster while quarantine is pending. */
export function membraneMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color("#7ff5d2") } },
    vertexShader: /* glsl */ `
      attribute float aPending;
      attribute float aPhase;
      varying vec3 vN;
      varying vec3 vV;
      varying float vPending;
      varying float vPhase;
      void main() {
        vec4 wp = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        vV = normalize(-wp.xyz);
        vPending = aPending;
        vPhase = aPhase;
        gl_Position = projectionMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec3 vN;
      varying vec3 vV;
      varying float vPending;
      varying float vPhase;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
        float breathe = 0.75 + 0.25 * sin(uTime * mix(1.3, 6.0, vPending) + vPhase);
        float a = (f * 1.25 + 0.06) * breathe * mix(0.9, 1.6, vPending);
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
}
