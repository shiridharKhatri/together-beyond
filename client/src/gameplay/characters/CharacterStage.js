import * as THREE from 'three/webgpu';
import { LightSource } from '../../engine/rendering/LightPool.js';
import { CharacterView } from './CharacterView.js';

/** Places both travellers in front of the menu camera, on the real terrain, while the lobby is open. */
export class CharacterStage {
  constructor(game) {
    this.game = game; this.views = {}; this.state = {}; const w = game.world; this.home = game.menuCamera; const c = w.level.json.lobbyShot ?? { pos: [0, 5.4, 133], yaw: 0 }; this.lights = new THREE.Group(); const key = new LightSource('#ffe9cc', 26, 14); key.position.set(0.4, 3.2, 4.2); this.lights.add(key); this.lights.position.set(...c.pos); w.scene.add(this.lights); w.lights.collect();
    for (const [id, x] of [['luna', -1.15], ['sol', 1.15]]) { const v = new CharacterView(id, w.characters[id], w.animations), px = c.pos[0] + x, pz = c.pos[2], y = w.level.terrain.height(px, pz); w.scene.add(v.root); v.yaw = x < 0 ? 0.22 : -0.22; this.views[id] = v; this.state[id] = { x: px, y, z: pz, fx: Math.sin(v.yaw), fz: Math.cos(v.yaw), vx: 0, vy: 0, vz: 0, mode: 0, grounded: true, carrying: false }; }
    const y = w.level.terrain.height(c.pos[0], c.pos[2]); let last = performance.now(); const hit = { y: 0, nx: 0, up: 1, nz: 0 }, ground = (x, _, z) => { hit.y = w.level.terrain.height(x, z); return hit; };
    game.menuCamera = () => { const cam = game.camera, now = performance.now(), dt = Math.min(0.05, (now - last) / 1000), wide = innerWidth / innerHeight > 1; last = now; for (const id in this.views) this.views[id].update(dt, this.state[id], { look: cam.position, ground }); cam.position.set(c.pos[0] + Math.sin(now * 0.0002) * 0.15, y + 1.35, c.pos[2] + (wide ? 5.1 : 7.4)); cam.lookAt(c.pos[0], y + (wide ? 0.72 : 0.9), c.pos[2]); if (cam.fov !== 40) { cam.fov = 40; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); };
  }
  highlight(levels) { for (const id in this.views) { const l = levels[id] ?? 0, v = this.views[id]; if (l > (v.level ?? 0)) { v.glow.value = 1.2; v.emote(l === 2 ? 'cheer' : 'wave'); } v.level = l; } }
  dispose() { this.game.menuCamera = this.home; Object.values(this.views).forEach((v) => v.dispose()); this.lights.removeFromParent(); }
}
