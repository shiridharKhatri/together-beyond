// Turns raw downloaded packs into the game's own source GLBs: kit packs with LODs, assembled characters, an animation library, audio.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Document } from '@gltf-transform/core';
import { mergeDocuments, prune, dedup, resample } from '@gltf-transform/functions';
import { ROOT, SOURCE, exists, walk } from './lib/util.mjs';
import { createIO, readPrimitive, simplifyWelded, thinCards, writePrimitive } from './lib/models.mjs';

const run = promisify(execFile);
const OUT = path.join(SOURCE, 'prepared');
const io = await createIO();
const src = async (pack, file) => {
  const all = (await walk(path.join(SOURCE, pack)));
  const hit = all.find((f) => f.endsWith('/' + file));
  if (!hit) throw new Error(`${file} not found in ${pack}`);
  return hit;
};
/** Some pack files reference textures by a slightly wrong name; resolve against the pack's own texture files. */
async function readGltf(file) {
  const json = JSON.parse(await fs.readFile(file, 'utf8')), dir = path.dirname(file), resources = {};
  const pack = file.slice(0, file.indexOf('/', SOURCE.length + 1));
  for (const r of [...(json.buffers ?? []), ...(json.images ?? [])]) {
    let p = path.join(dir, decodeURIComponent(r.uri));
    if (!await exists(p)) {
      const base = path.basename(p).replace(/_png\.png$/, '.png');
      p = (await walk(pack)).find((f) => path.basename(f) === base);
      if (!p) throw new Error(`missing ${r.uri} for ${path.basename(file)}`);
    }
    resources[r.uri] = new Uint8Array(await fs.readFile(p));
  }
  return io.readJSON({ json, resources });
}

// ---------------------------------------------------------------- kits
const NATURE = {
  trees: ['CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'CommonTree_4', 'CommonTree_5', 'Pine_1', 'Pine_2', 'Pine_3', 'Pine_4', 'Pine_5',
    'TwistedTree_1', 'TwistedTree_2', 'TwistedTree_3', 'TwistedTree_4', 'TwistedTree_5', 'DeadTree_2', 'DeadTree_5'],
  lod: ['Bush_Common', 'Bush_Common_Flowers', 'Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3', 'Flower_4_Group', 'Flower_3_Group'],
  plain: ['Clover_1', 'Clover_2', 'Fern_1', 'Flower_3_Single', 'Flower_4_Single', 'Grass_Common_Short', 'Grass_Common_Tall', 'Grass_Wispy_Short',
    'Grass_Wispy_Tall', 'Mushroom_Common', 'Mushroom_Laetiporus', 'Pebble_Round_1', 'Pebble_Round_3', 'Pebble_Square_1', 'Pebble_Square_5', 'Petal_1', 'Petal_4',
    'Plant_1', 'Plant_1_Big', 'Plant_7', 'Plant_7_Big', 'RockPath_Round_Wide', 'RockPath_Round_Thin', 'RockPath_Square_Wide', 'RockPath_Square_Small_1'],
};
const VILLAGE = ['Wall_Arch', 'Wall_UnevenBrick_Straight', 'Wall_UnevenBrick_Door_Round', 'Corner_Exterior_Brick', 'Floor_UnevenBrick', 'Floor_WoodDark',
  'Prop_Brick1', 'Prop_Brick2', 'Prop_Brick3', 'Prop_Brick4', 'Prop_Vine1', 'Prop_Vine2', 'Prop_Vine4', 'Prop_Vine5', 'Prop_Vine6', 'Prop_Vine9',
  'Stairs_Exterior_Straight', 'Prop_Support', 'Prop_WoodenFence_Single', 'Prop_WoodenFence_Extension1', 'Roof_Log', 'Prop_Crate', 'Prop_Wagon', 'DoorFrame_Round_Brick', 'Door_8_Round'];
const PROPS = ['Banner_1', 'Banner_2', 'Barrel', 'Bench', 'BookStand', 'Book_Stack_1', 'Chest_Wood', 'Crate_Wooden', 'Lantern_Wall', 'Torch_Metal', 'Vase_2', 'Vase_4',
  'Vase_Rubble_Medium', 'Rope_1', 'Rope_2', 'Scroll_1', 'Chalice', 'Coin', 'Cauldron', 'CandleStick_Triple', 'Stool', 'Pot_1'];

async function buildKit(name, pack, entries) {
  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene(name), materials = new Map();
  for (const { id, file, lods } of entries) {
    const part = await readGltf(await src(pack, file));
    const prims = [];
    for (const node of part.getRoot().listNodes()) if (node.getMesh()) for (const p of node.getMesh().listPrimitives()) prims.push([p, node.getWorldMatrix()]);
    const geos = [];
    for (const [p, m] of prims) {
      const mat = p.getMaterial(), key = mat.getName();
      if (!materials.has(key)) {
        // copy the material (and its textures) into the kit once
        const c = doc.createMaterial(key).setAlphaMode(/Leaves|Leaf|Flowers|Vine|Grass/.test(key) ? 'MASK' : 'OPAQUE').setAlphaCutoff(0.5)
          .setDoubleSided(/Leaves|Flowers|Vine|Grass|Banner|Cloth/.test(key)).setRoughnessFactor(0.9).setMetallicFactor(mat.getMetallicRoughnessTexture() ? 1 : 0)
          .setBaseColorFactor(mat.getBaseColorFactor());
        const tex = async (t) => t && doc.createTexture(t.getName() || t.getURI()).setImage(t.getImage()).setMimeType(t.getMimeType());
        const base = await tex(mat.getBaseColorTexture()), nor = await tex(mat.getNormalTexture()), orm = await tex(mat.getMetallicRoughnessTexture());
        c.setBaseColorTexture(base ?? null).setNormalTexture(nor ?? null).setMetallicRoughnessTexture(orm ?? null);
        if (orm) c.setRoughnessFactor(1);
        materials.set(key, c);
      }
      geos.push({ g: readPrimitive(p, undefined, m), mat: materials.get(key) });
    }
    const add = (suffix, list) => {
      const mesh = doc.createMesh(id + suffix);
      for (const { g, mat } of list) mesh.addPrimitive(writePrimitive(doc, buffer, g, mat));
      scene.addChild(doc.createNode(id + suffix).setMesh(mesh));
    };
    add('', geos);
    (lods ?? []).forEach(({ cards, solid }, i) => add(`__L${i + 1}`, geos.map(({ g, mat }) => {
      if (/Leaves|Flowers/.test(mat.getName())) { const t = thinCards(g, cards); if (t.components > 12) return { g: t.geometry, mat }; }
      return { g: simplifyWelded(g, solid, i ? 0.08 : 0.02), mat };
    })));
  }
  await doc.transform(dedup(), prune());
  await fs.mkdir(OUT, { recursive: true });
  await io.write(path.join(OUT, `${name}.glb`), doc);
  console.log(`kit ${name}: ${entries.length} models`);
}

// ---------------------------------------------------------------- animations
import { CLIPS, buildTraveller } from './lib/travellers.mjs';
import { authorClips } from './lib/author-clips.mjs';
async function buildAnimations() {
  let target;
  for (const [file, clips] of Object.entries(CLIPS)) {
    const doc = await io.read(await src('kaykit-kaykit-character-animations', `Rig_Medium_${file}.glb`));
    for (const a of doc.getRoot().listAnimations()) {
      const id = clips[a.getName()];
      if (!id) { a.dispose(); continue; }
      a.setName(id);
      for (const c of a.listChannels()) if (c.getTargetPath() === 'scale' || (c.getTargetPath() === 'translation' && c.getTargetNode().getName() !== 'hips')) c.dispose();
    }
    for (const n of doc.getRoot().listNodes()) if (n.getMesh()) n.dispose();
    for (const x of [...doc.getRoot().listSkins(), ...doc.getRoot().listMeshes(), ...doc.getRoot().listMaterials(), ...doc.getRoot().listTextures()]) x.dispose();
    if (!target) { target = doc; continue; }
    const before = new Map(target.getRoot().listNodes().map((n) => [n.getName(), n]));
    mergeDocuments(target, doc);
    const extra = target.getRoot().listScenes()[1];
    for (const a of target.getRoot().listAnimations()) for (const c of a.listChannels()) c.setTargetNode(before.get(c.getTargetNode().getName()));
    const spare = []; extra.traverse((n) => spare.push(n)); spare.forEach((n) => n.dispose()); extra.dispose();
  }
  const buffers = target.getRoot().listBuffers();
  for (const a of target.getRoot().listAccessors()) a.setBuffer(buffers[0]);
  buffers.slice(1).forEach((b) => b.dispose());
  await authorClips(target, io);
  await target.transform(resample({ tolerance: 1e-4 }), prune({ keepLeaves: true }));
  await io.write(path.join(OUT, 'animations.glb'), target);
  console.log(`animations: ${target.getRoot().listAnimations().map((a) => a.getName()).join(' ')}`);
}

// ---------------------------------------------------------------- audio
import { AUDIO } from './audio-sources.mjs';
async function buildAudio() {
  for (const a of AUDIO) {
    const inFile = await src(a.pack, a.file), out = path.join(ROOT, 'client/public/assets/audio', a.out);
    if (await exists(out)) continue;
    await fs.mkdir(path.dirname(out), { recursive: true });
    const args = ['-v', 'error', '-y'];
    if (a.start != null) args.push('-ss', String(a.start));
    if (a.duration) args.push('-t', String(a.duration));
    args.push('-i', inFile);
    if (a.loopFade) { // crossfade the tail into the head so ambience loops without a seam
      const d = a.duration, f = a.loopFade;
      args.push('-filter_complex', `[0:a]asplit[a][b];[a]atrim=${f}:${d},asetpts=PTS-STARTPTS[m];[b]atrim=0:${f},asetpts=PTS-STARTPTS[h];[m][h]acrossfade=d=${f}:c1=qsin:c2=qsin,loudnorm=I=${a.lufs ?? -24}[o]`, '-map', '[o]');
    } else args.push('-af', a.lufs ? `loudnorm=I=${a.lufs}` : 'anull');
    args.push('-map_metadata', '-1', '-ar', '44100', '-ac', a.mono ? '1' : '2', '-c:a', 'libmp3lame', '-b:a', a.mono ? '96k' : '128k', out);
    await run('ffmpeg', args);
  }
  console.log(`audio: ${AUDIO.length} clips`);
}

const only = process.argv.slice(2), want = (n) => !only.length || only.includes(n);
const tree = [{ cards: 0.4, solid: 0.3 }, { cards: 0.14, solid: 0.05 }], mid = [{ cards: 0.35, solid: 0.35 }];
if (want('kits')) {
  await buildKit('nature', 'quaternius-stylized-nature-megakit', [...NATURE.trees.map((id) => ({ id, file: `glTF/${id}.gltf`, lods: tree })),
    ...NATURE.lod.map((id) => ({ id, file: `glTF/${id}.gltf`, lods: mid })), ...NATURE.plain.map((id) => ({ id, file: `glTF/${id}.gltf` }))]);
  await buildKit('ruins', 'quaternius-medieval-village-megakit', VILLAGE.map((id) => ({ id, file: `glTF/${id}.gltf` })));
  await buildKit('props', 'quaternius-fantasy-props-megakit', PROPS.map((id) => ({ id, file: `glTF/${id}.gltf` })));
}
if (want('characters')) for (const n of ['luna', 'sol']) await buildTraveller(n, { io, out: OUT, find: (f) => src('kaykit-kaykit-adventurers', f) });
if (want('animations')) await buildAnimations();
if (want('audio')) await buildAudio();
