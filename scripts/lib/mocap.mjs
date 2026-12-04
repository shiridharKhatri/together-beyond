// Reads Acclaim skeletons and motions (.asf / .amc) from the CMU Graphics Lab database and returns joint positions in metres.
import fs from 'node:fs';
import * as THREE from 'three';

const D = Math.PI / 180, UNIT = 2.54 / 45; // CMU stores lengths in inches divided by 0.45
const euler = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x * D, y * D, z * D, 'ZYX')); // x first, then y, then z, about fixed axes

export function readSkeleton(file) {
  const text = fs.readFileSync(file, 'utf8'), bones = { root: { name: 'root', dir: new THREE.Vector3(), length: 0, axis: new THREE.Quaternion(), dof: ['tx', 'ty', 'tz', 'rx', 'ry', 'rz'] } }, order = ['root'];
  for (const m of text.matchAll(/begin\s+id[^\n]*\n([\s\S]*?)end/g)) { const f = Object.fromEntries(m[1].trim().split('\n').map((l) => l.trim().split(/\s+/)).map(([k, ...v]) => [k, v])), n = f.name[0]; bones[n] = { name: n, dir: new THREE.Vector3(...f.direction.map(Number)), length: +f.length[0] * UNIT, axis: euler(...f.axis.slice(0, 3).map(Number)), dof: f.dof ?? [] }; }
  const h = text.slice(text.indexOf(':hierarchy')); for (const l of h.split('\n')) { const [p, ...c] = l.trim().split(/\s+/); if (!bones[p]) continue; for (const k of c) if (bones[k]) { bones[k].parent = p; order.push(k); } }
  return { bones, order };
}
/** @returns frames of { joint: Vector3 } where each joint is the far end of its bone, plus root rotation. */
export function readMotion(skeleton, file) {
  const frames = []; let cur = null; for (const l of fs.readFileSync(file, 'utf8').split('\n')) { const p = l.trim().split(/\s+/); if (/^\d+$/.test(p[0]) && p.length === 1) frames.push(cur = {}); else if (cur && skeleton.bones[p[0]]) cur[p[0]] = p.slice(1).map(Number); }
  return frames.map((f) => {
    const at = {}, rot = {}; for (const n of skeleton.order) {
      const b = skeleton.bones[n], v = Object.fromEntries(b.dof.map((d, i) => [d, f[n]?.[i] ?? 0])), r = euler(v.rx ?? 0, v.ry ?? 0, v.rz ?? 0); if (n === 'root') { at.root = new THREE.Vector3(v.tx, v.ty, v.tz).multiplyScalar(UNIT); rot.root = r; continue; }
      rot[n] = rot[b.parent].clone().multiply(b.axis).multiply(r).multiply(b.axis.clone().invert()); at[n] = at[b.parent].clone().add(b.dir.clone().multiplyScalar(b.length).applyQuaternion(rot[n]));
    }
    at.turn = rot; return at;
  });
}
