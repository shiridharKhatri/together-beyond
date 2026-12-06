import * as THREE from 'three/webgpu';
import { Fn, clamp, dot, fog, max, mix, normalize, oneMinus, positionWorld, cameraPosition, pow, texture, time, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { env, fogAmount, fogColor, noiseTex, smoothstep } from '../rendering/shared-nodes.js';

export const TIMES = { // sun direction, sun colour, sun power, sky top, horizon, haze near, haze far, ambient, hdri
  morning: { dir: [0.5, 0.5, 0.42], sun: '#ffe4bb', power: 5.2, top: '#1f6cc0', mid: '#93cdea', near: '#a9cbbd', far: '#a7cbe0', sky: '#c7e0ee', ground: '#8a945c', ambient: 2.1, hdri: 0.62 },
  alpine: { dir: [0.45, 0.55, 0.42], sun: '#fff3e4', power: 4.1, top: '#2c6dbf', mid: '#a9c9e6', near: '#b2c3d3', far: '#a6bfd8', sky: '#d2e2f1', ground: '#77828c', ambient: 1.6, hdri: 0.52 }, // cold, clear mountain light
  afternoon: { dir: [0.35, 0.85, 0.3], sun: '#fff1d6', power: 5, top: '#2f78c4', mid: '#a6d2ea', near: '#b6cfd2', far: '#a9cbe0', sky: '#cfe6f6', ground: '#848d58', ambient: 1.9, hdri: 0.62 },
  golden: { dir: [0.72, 0.3, 0.3], sun: '#ffc178', power: 5, top: '#4b79ab', mid: '#f0d0a4', near: '#d6c7a2', far: '#d9c3a9', sky: '#cfd6e6', ground: '#857a4a', ambient: 1.5, hdri: 0.48 },
  sunset: { dir: [0.85, 0.14, 0.2], sun: '#ff9257', power: 3.6, top: '#3a4b86', mid: '#f0a37b', near: '#b98f86', far: '#c59a93', sky: '#9aa2cf', ground: '#4f4636', ambient: 0.7, hdri: 0.28 },
  night: { dir: [-0.4, 0.6, 0.35], sun: '#9db9ff', power: 1.2, top: '#0a1330', mid: '#24345e', near: '#1a2947', far: '#1c2c50', sky: '#4a64a8', ground: '#17221d', ambient: 0.55, hdri: 0.12 },
};
export const WEATHER = { clear: { clouds: 0.36, fog: 1, sun: 1, rain: 0, wind: 0.8 }, cloudy: { clouds: 0.5, fog: 1.1, sun: 0.88, rain: 0, wind: 1 }, overcast: { clouds: 0.85, fog: 1.5, sun: 0.5, rain: 0, wind: 1.2 }, rain: { clouds: 0.95, fog: 1.8, sun: 0.38, rain: 1, wind: 1.6 }, fog: { clouds: 0.8, fog: 3.2, sun: 0.5, rain: 0, wind: 0.5 }, snow: { clouds: 0.9, fog: 1.9, sun: 0.6, rain: 0, wind: 1 } };

/** Sky, sun, ambient light, haze and their transitions. */
export class Atmosphere {
  constructor(scene, renderer, graphics) {
    Object.assign(this, { scene, renderer, graphics, focus: new THREE.Vector3() });
    this.u = { top: uniform(new THREE.Color()), mid: uniform(new THREE.Color()), clouds: uniform(0.4), dawn: uniform(0) };
    this.sun = new THREE.DirectionalLight(0xffffff, 4); this.sun.castShadow = true; this.hemi = new THREE.HemisphereLight(0xffffff, 0x445533, 1); this.caveLight = new THREE.AmbientLight('#3f6f8f', 0); scene.add(this.sun, this.sun.target, this.hemi, this.caveLight);
    const s = this.sun.shadow; s.mapSize.setScalar(graphics.shadow); s.bias = -0.0005; s.normalBias = 0.05; s.radius = 2.2; const r = (this.radius = graphics.shadowRadius); Object.assign(s.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 190 }); s.camera.updateProjectionMatrix(); s.camera.layers.enable(2);
    scene.fogNode = fog(fogColor(), fogAmount()); scene.backgroundNode = this.skyNode(); this.state = null; this.cave = 0; this.set('morning', 'clear', true);
  }
  skyNode() {
    const { top, mid, clouds } = this.u;
    return Fn(() => {
      const d = normalize(positionWorld.sub(cameraPosition)), y = max(d.y, 0.0), sd = max(dot(d, env.sunDir), 0);
      let c = mix(vec3(mid), vec3(top), pow(clamp(y.mul(1.35), 0, 1), 0.55)); c = mix(vec3(env.fogFar), c, smoothstep(-0.02, 0.2, d.y));
      const p = d.xz.div(y.add(0.16)).mul(0.085).add(vec2(time.mul(0.0011), time.mul(0.0006))), n = texture(noiseTex, p), n2 = texture(noiseTex, p.mul(2.9).add(0.31)), dens = n.r.mul(0.62).add(n2.g.mul(0.38)), lit = texture(noiseTex, p.add(env.sunDir.xz.mul(0.012))).r;
      const cover = smoothstep(oneMinus(clouds).mul(0.62).add(0.12), oneMinus(clouds).mul(0.62).add(0.4), dens).mul(smoothstep(0.015, 0.22, d.y)), cc = mix(vec3(0.62, 0.69, 0.78), vec3(1.0, 0.97, 0.92), clamp(n.r.sub(lit).mul(3.6).add(0.62), 0, 1)).mul(mix(vec3(1), vec3(env.sunColor), 0.35)).mul(vec3(mid).mul(0.55).add(0.5));
      c = mix(c, cc, cover.mul(0.9)); c = c.add(vec3(env.sunColor).mul(pow(sd, 900).mul(8).add(pow(sd, 60).mul(0.42)).add(pow(sd, 7).mul(0.2))).mul(oneMinus(cover.mul(0.65))));
      c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.4);
      return vec4(mix(c, vec3(0.02, 0.035, 0.05), env.cave.mul(0.85)), 1);
    })();
  }
  async setEnvironment(hdr) { const pm = new THREE.PMREMGenerator(this.renderer.three); this.envRT = pm.fromEquirectangular(hdr); this.scene.environment = this.envRT.texture; pm.dispose(); }
  set(time, weather = this.weather, instant = false) {
    const t = TIMES[time], w = WEATHER[weather]; this.time = time; this.weather = weather;
    this.goal = { dir: new THREE.Vector3(...t.dir).normalize(), sun: new THREE.Color(t.sun), power: t.power * w.sun, top: new THREE.Color(t.top).lerp(new THREE.Color('#8a979e'), (1 - w.sun) * 0.8), mid: new THREE.Color(t.mid).lerp(new THREE.Color('#aab4b6'), (1 - w.sun) * 0.8), near: new THREE.Color(t.near), far: new THREE.Color(t.far), sky: new THREE.Color(t.sky), ground: new THREE.Color(t.ground), ambient: t.ambient, hdri: t.hdri, clouds: w.clouds, fog: 0.0025 * w.fog, wind: w.wind, rain: w.rain };
    if (instant || !this.state) { this.state = { ...this.goal }; for (const k in this.state) if (this.state[k].clone) this.state[k] = this.state[k].clone(); }
  }
  update(dt, focus, caveGoal) {
    const k = 1 - Math.exp(-dt * 0.45), s = this.state; for (const n in this.goal) { const g = this.goal[n]; if (g.lerp) s[n].lerp(g, k); else s[n] += (g - s[n]) * k; } s.dir.normalize();
    this.cave += (caveGoal - this.cave) * (1 - Math.exp(-dt * 1.6)); const c = this.cave, open = 1 - c;
    env.sunDir.value.copy(s.dir); env.sunColor.value.copy(s.sun); env.fogNear.value.copy(s.near); env.fogFar.value.copy(s.far); env.fogDensity.value = s.fog; env.cave.value = c; env.wind.value = s.wind; env.wet.value = s.rain; env.fogHeight.value += (focus.y + 2 - env.fogHeight.value) * k;
    this.u.top.value.copy(s.top); this.u.mid.value.copy(s.mid); this.u.clouds.value = s.clouds; this.sun.color.copy(s.sun); this.sun.intensity = s.power * (0.06 + 0.94 * open); this.hemi.color.copy(s.sky); this.hemi.groundColor.copy(s.ground); this.hemi.intensity = s.ambient * (0.25 + 0.75 * open); this.caveLight.intensity = c * 0.55; this.scene.environmentIntensity = s.hdri * (0.2 + 0.8 * open);
    // follow the player in whole shadow texels so edges do not crawl
    const q = this.q ??= new THREE.Matrix4(), v = this.v ??= new THREE.Vector3(), texel = 2 * this.radius / this.graphics.shadow; q.lookAt(s.dir, this.origin ??= new THREE.Vector3(), THREE.Object3D.DEFAULT_UP); v.copy(focus).applyMatrix4((this.inverse ??= new THREE.Matrix4()).copy(q).invert()); v.x = Math.round(v.x / texel) * texel; v.y = Math.round(v.y / texel) * texel; v.applyMatrix4(q); this.sun.target.position.copy(v); this.sun.position.copy(v).addScaledVector(s.dir, 95); this.sun.target.updateMatrixWorld();
  }
  dispose() { this.sun.dispose(); this.envRT?.dispose(); }
}
