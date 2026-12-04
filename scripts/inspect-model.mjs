// Usage: node scripts/inspect-model.mjs <file.gltf|glb> [...]  – prints size, triangles, materials, rig and clips.
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

export async function makeIO() {
  await MeshoptDecoder.ready;
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
}
export function describe(doc) {
  const root = doc.getRoot();
  let triangles = 0;
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) triangles += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
  const b = getBounds(root.getDefaultScene() ?? root.listScenes()[0]);
  return {
    triangles: Math.round(triangles),
    size: b.max.map((v, i) => +(v - b.min[i]).toFixed(2)), min: b.min.map((v) => +v.toFixed(2)),
    materials: root.listMaterials().map((m) => m.getName()),
    textures: root.listTextures().map((t) => ({ name: t.getName() || t.getURI(), size: t.getSize() })),
    joints: root.listSkins()[0]?.listJoints().length ?? 0,
    clips: root.listAnimations().map((a) => a.getName()),
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const io = await makeIO(), brief = process.argv.includes('--brief');
  for (const f of process.argv.slice(2).filter((a) => !a.startsWith('--'))) {
    const d = describe(await io.read(f));
    if (brief) console.log(path.basename(f).replace(/\.gl(tf|b)$/, ''), `${d.triangles}t`, d.size.join('x'), `min ${d.min.join(',')}`, d.materials.join('+'));
    else console.log(path.basename(f), JSON.stringify(d, null, 1));
  }
}
