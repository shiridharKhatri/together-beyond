// Prepared GLBs -> production GLBs: KTX2/Basis textures, Meshopt geometry. Also packs terrain textures and copies decoders.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { encodeToKTX2 } from 'ktx2-encoder';
import { KHRTextureBasisu } from '@gltf-transform/extensions';
import { listTextureSlots, meshopt, prune, dedup } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { PUBLIC, ROOT, SOURCE, hashFile, readJson, writeJson } from './lib/util.mjs';
import { createIO } from './lib/models.mjs';

const io = await createIO(), PREP = path.join(SOURCE, 'prepared'), STAMP = path.join(ROOT, '.asset-cache/optimize.json');
const stamps = await readJson(STAMP, {}), self = 'pipeline-1' /* bump to force a full re-encode */;

const decode = async (b) => { const { data, info } = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data: new Uint8Array(data), width: info.width, height: info.height }; };
export async function toKTX2(image, { size, normal = false, uastc = false, srgb = true }) {
  const pot = (v) => 2 ** Math.round(Math.log2(v)), m = await sharp(image).metadata();
  const png = await sharp(image).resize(Math.min(size, pot(m.width)), Math.min(size, pot(m.height)), { fit: 'fill' }).png().toBuffer();
  return encodeToKTX2(new Uint8Array(png), {
    isUASTC: uastc || normal, generateMipmap: true, imageDecoder: decode, isNormalMap: normal, isPerceptual: srgb && !normal, isSetKTX2SRGBTransferFunc: srgb && !normal,
    qualityLevel: 200, compressionLevel: 2, needSupercompression: true, enableRDO: true, rdoQualityLevel: 1,
  });
}

async function optimizeGlb(name, dest, { size, sizes = {}, keepAttributes = false }) {
  const input = path.join(PREP, `${name}.glb`), output = path.join(PUBLIC, dest), key = await hashFile(input) + self + JSON.stringify({ size, ...(keepAttributes && { keepAttributes }), sizes: Object.entries(sizes).map(String) });
  if (stamps[dest] === key && await fs.access(output).then(() => 1, () => 0)) return console.log(`= ${dest}`);
  const doc = await io.read(input);
  for (const t of doc.getRoot().listTextures()) {
    const slots = listTextureSlots(t), normal = slots.some((s) => /normal/i.test(s)), color = slots.some((s) => /baseColor|emissive/i.test(s));
    const limit = Object.entries(sizes).find(([re]) => new RegExp(re).test(t.getName()))?.[1] ?? size;
    t.setImage(await toKTX2(t.getImage(), { size: limit, normal, srgb: color })).setMimeType('image/ktx2').setURI('');
  }
  if (doc.getRoot().listTextures().length) doc.createExtension(KHRTextureBasisu).setRequired(true);
  await doc.transform(dedup(), prune({ keepLeaves: true, keepAttributes }), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }));
  await fs.mkdir(path.dirname(output), { recursive: true });
  await io.write(output, doc);
  stamps[dest] = key; await writeJson(STAMP, stamps);
  console.log(`+ ${dest} ${((await fs.stat(input)).size / 1e6).toFixed(1)} -> ${((await fs.stat(output)).size / 1e6).toFixed(2)} MB`);
}

/** Terrain albedo is stored as detail relative to its own mean, so the shader can art-direct the palette. Roughness rides in alpha. */
async function terrainLayer(asset, dest, { contrast = 1, blur = 0, normal = true, saturation = 0.5 }) {
  const dir = path.join(SOURCE, `polyhaven-${asset}`), f = (k) => path.join(dir, `${asset}_${k}_1k.jpg`);
  const key = `${self}${asset}${contrast}${blur}${saturation}`; if (stamps[dest] === key) return console.log(`= ${dest}`);
  let img = sharp(f('diff')); if (blur) img = img.median(blur);
  const { data, info } = await img.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const arm = await sharp(f('arm')).removeAlpha().raw().toBuffer();
  // remove low-frequency blotches so the repeat is not recognisable from a distance
  const low = await sharp(f('diff')).blur(60).removeAlpha().raw().toBuffer();
  const out = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0, n = info.width * info.height; i < n; i++) {
    const d = [0, 1, 2].map((c) => data[i * 3 + c] / Math.max(8, low[i * 3 + c])), g = (d[0] + d[1] + d[2]) / 3;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.max(0, Math.min(255, 128 * (1 + (g + (d[c] - g) * saturation - 1) * contrast) * (0.75 + 0.25 * arm[i * 3] / 255)));
    out[i * 4 + 3] = arm[i * 3 + 1];
  }
  const png = await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
  await fs.mkdir(path.join(PUBLIC, 'textures', path.dirname(dest)), { recursive: true });
  await fs.writeFile(path.join(PUBLIC, 'textures', `${dest}_d.ktx2`), await toKTX2(png, { size: 1024, uastc: true, srgb: false }));
  if (normal) await fs.writeFile(path.join(PUBLIC, 'textures', `${dest}_n.ktx2`), await toKTX2(await fs.readFile(f('nor_gl')), { size: 1024, normal: true }));
  stamps[dest] = key; await writeJson(STAMP, stamps); console.log(`+ textures/${dest}`);
}

await optimizeGlb('nature', 'vegetation/nature.glb', { size: 1024, sizes: { 'Leaves_(Normal|Twisted)|Leaf_Pine': 512, Grass: 256 } });
await optimizeGlb('ruins', 'environments/ruins.glb', { size: 1024 });
await optimizeGlb('props', 'props/props.glb', { size: 1024 });
await optimizeGlb('luna', 'characters/luna/luna.glb', { size: 1024, keepAttributes: true });
await optimizeGlb('sol', 'characters/sol/sol.glb', { size: 1024, keepAttributes: true });
await optimizeGlb('animations', 'animations/animations.glb', { size: 1 });

await terrainLayer('leafy_grass', 'ground/grass', { contrast: 0.55, blur: 3 });
await terrainLayer('grass_path_3', 'ground/path', { contrast: 0.7, blur: 3, normal: false });
await terrainLayer('forest_ground_04', 'ground/dirt', { contrast: 0.8, blur: 3 });
await terrainLayer('rock_face_03', 'rocks/cliff', { contrast: 0.9, blur: 3 });
await terrainLayer('mossy_rock', 'rocks/mossy', { contrast: 0.6, blur: 5, normal: false, saturation: 0.6 });
await terrainLayer('large_sandstone_blocks_01', 'rocks/blocks', { contrast: 0.9, blur: 3 });
await terrainLayer('mossy_stone_wall', 'rocks/masonry', { contrast: 0.9, blur: 3, saturation: 0.8 });

await fs.mkdir(path.join(PUBLIC, 'hdri'), { recursive: true });
await fs.copyFile(path.join(SOURCE, 'polyhaven-hdri-sky/qwantani_morning_puresky_1k.hdr'), path.join(PUBLIC, 'hdri/morning.hdr'));
const basis = path.join(ROOT, 'node_modules/three/examples/jsm/libs/basis');
await fs.mkdir(path.join(PUBLIC, 'decoders/basis'), { recursive: true });
for (const f of ['basis_transcoder.js', 'basis_transcoder.wasm']) await fs.copyFile(path.join(basis, f), path.join(PUBLIC, 'decoders/basis', f));
