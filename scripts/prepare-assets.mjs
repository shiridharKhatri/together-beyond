// Turns raw downloaded packs into the game's own source GLBs: kit packs with LODs, assembled characters, an animation library, audio.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { Document } from '@gltf-transform/core';
import { mergeDocuments, prune, dedup, resample } from '@gltf-transform/functions';
import { ROOT, SOURCE, exists, walk } from './lib/util.mjs';
import { compact, createIO, hslToRgb, readPrimitive, rgbToHsl, simplifyGeometry, simplifyWelded, thinCards, writePrimitive } from './lib/models.mjs';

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

// ---------------------------------------------------------------- characters
const OUTFIT = 'quaternius-modular-character-outfits-fantasy', BASE = 'quaternius-universal-base-characters';
async function recolor(image, fn) {
  const { data, info } = await sharp(image).removeAlpha().resize(2048, 2048, { fit: 'inside', withoutEnlargement: true }).raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 3) {
    const [h, s, l] = rgbToHsl(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255);
    const c = hslToRgb(...fn(h, s, l).map((v, k) => k ? Math.min(1, Math.max(0, v)) : (v + 360) % 360));
    for (let k = 0; k < 3; k++) data[i + k] = c[k] * 255;
  }
  return new Uint8Array(await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer());
}
const mix = (a, b, t) => a + (b - a) * t;
const CHARACTERS = {
  luna: {
    outfit: 'Female_Ranger.gltf', skip: /Hood/, body: 'Superhero_Female_FullBody.gltf', hair: 'Hair_Long.gltf', bodyMat: /Superhero_Female/, neck: 1.42,
    skin: 'T_Superhero_Female_Light_BaseColor.png', cloth: 'T_Ranger_BaseColor.png',
    dye: {
      MI_Ranger: (h, s, l) => (s < 0.14 || l > 0.62 ? [222, 0.16, l]                       // metal and stitching -> silver
        : h > 75 && h < 190 ? (l < 0.14 ? [238, 0.3, l * 2.6 + 0.16] : [218 + (l - 0.25) * 40, mix(s, 0.62, 0.7), l * 1.25 + 0.03]) // tunic -> blue
          : [268, 0.27, l * 0.95 + 0.04]),                                                 // leather -> soft purple
      hair: (h, s, l) => [232, 0.2, l * 1.08], eye: (h, s, l) => (h > 12 && h < 45 && s > 0.45 && l < 0.5 ? [212, 0.75, l * 1.5] : [h, s, l]),
    },
  },
  sol: {
    outfit: 'Male_Peasant.gltf', skip: /^$/, body: 'Superhero_Male_FullBody.gltf', hair: 'Hair_SimpleParted.gltf', bodyMat: /Superhero_Male/, neck: 1.46,
    extra: ['Male_Ranger_Acc_Pauldron.gltf'], skin: 'T_Superhero_Male_Ligh.png', cloth: 'T_Peasant_BaseColor.png',
    dye: {
      MI_Peasant: (h, s, l) => (l > 0.36 && s < 0.35 ? [40, 0.62, l * 0.92]                 // shirt -> gold
        : l > 0.2 && h < 50 ? [26, 0.82, l * 1.35]                                          // trim -> orange
          : h > 30 && l < 0.2 ? [105, 0.38, l * 1.9 + 0.05]                                 // trousers -> green
            : [24, Math.min(s, 0.5), l * 1.35 + 0.02]),
      MI_Ranger: (h, s, l) => (h > 75 && h < 190 ? [98, 0.45, l * 1.1] : [30, s, l * 1.1]),
      hair: (h, s, l) => [20, 0.62, l * 0.62], eye: (h, s, l) => (h > 12 && h < 45 && s > 0.45 && l < 0.5 ? [110, 0.5, l * 1.2] : [h, s, l]),
    },
  },
};

async function buildCharacter(name, cfg) {
  const doc = await readGltf(await src(OUTFIT, 'Outfits/' + cfg.outfit));
  const root = doc.getRoot(), buffer = root.listBuffers()[0], scene = root.listScenes()[0], skin = root.listSkins()[0];
  const joints = skin.listJoints(), jointIndex = new Map(joints.map((j, i) => [j.getName(), i]));
  for (const n of root.listNodes()) if (n.getMesh() && cfg.skip.test(n.getName())) n.dispose();
  const holder = root.listNodes().find((n) => n.getMesh()).getParentNode() ?? scene;

  const graft = async (part, filterNode, filterTri, matName) => {
    for (const node of part.getRoot().listNodes()) {
      if (!node.getMesh() || !filterNode(node.getName())) continue;
      const remap = node.getSkin().listJoints().map((j) => { const i = jointIndex.get(j.getName()); if (i === undefined) throw new Error(`joint ${j.getName()} missing`); return i; });
      for (const p of node.getMesh().listPrimitives()) {
        let g = readPrimitive(p, ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0']);
        g.JOINTS_0 = g.JOINTS_0.map((j) => remap[j]);
        const id = [];
        for (let i = 0; i < g.indices.length; i += 3) if (filterTri(g, [g.indices[i], g.indices[i + 1], g.indices[i + 2]], p.getMaterial())) id.push(g.indices[i], g.indices[i + 1], g.indices[i + 2]);
        if (!id.length) continue;
        g = compact({ ...g, indices: Uint32Array.from(id) });
        const m = p.getMaterial(), key = matName(m.getName());
        let mat = root.listMaterials().find((x) => x.getName() === key);
        if (!mat) {
          const tex = (t) => t && doc.createTexture(t.getName() || t.getURI()).setImage(t.getImage()).setMimeType(t.getMimeType());
          mat = doc.createMaterial(key).setBaseColorTexture(tex(m.getBaseColorTexture()) ?? null).setNormalTexture(tex(m.getNormalTexture()) ?? null)
            .setRoughnessFactor(/Eye/.test(key) ? 0.25 : 0.75).setMetallicFactor(0).setDoubleSided(/Hair/.test(key));
        }
        holder.addChild(doc.createNode(node.getName()).setSkin(skin).setMesh(doc.createMesh(node.getName()).addPrimitive(writePrimitive(doc, buffer, g, mat))));
      }
    }
  };
  const all = () => true;
  // head and neck come from the base body; everything the outfit covers is discarded
  await graft(await readGltf(await src(BASE, cfg.body)), all, (g, tri, m) => !cfg.bodyMat.test(m.getName()) || tri.every((v) => g.POSITION[v * 3 + 1] > cfg.neck && Math.abs(g.POSITION[v * 3]) < 0.13), (n) => n);
  await graft(await readGltf(await src(BASE, 'Rigged to Head Bone/glTF (Godot -Unreal)/' + cfg.hair)), all, all, () => 'MI_Hair');
  for (const e of cfg.extra ?? []) {
    const part = await readGltf(await src(OUTFIT, 'Modular Parts/' + e));
    await graft(part, all, all, (n) => n);
    const orig = part.getRoot().listMaterials()[0], mat = root.listMaterials().find((m) => m.getName() === orig.getName()), orm = orig.getMetallicRoughnessTexture();
    if (orm) mat.setMetallicRoughnessTexture(doc.createTexture('T_Ranger_ORM').setImage(orm.getImage()).setMimeType(orm.getMimeType())).setMetallicFactor(1).setRoughnessFactor(1);
  }

  for (const mat of root.listMaterials()) {
    const n = mat.getName(), t = mat.getBaseColorTexture();
    if (/Superhero/.test(n)) t.setImage(new Uint8Array(await fs.readFile(await src(BASE, 'Base Characters/Textures/' + cfg.skin)))).setMimeType('image/png');
    if (/MI_Regular/.test(n)) { // hands: use the light skin set to match the face
      const tone = cfg.skin, face = await fs.readFile(await src(BASE, 'Base Characters/Textures/' + tone));
      const { channels: c } = await sharp(face).resize(64, 64).extract({ left: 40, top: 30, width: 10, height: 10 }).stats();
      const { data, info } = await sharp(t.getImage()).removeAlpha().resize(512, 512).raw().toBuffer({ resolveWithObject: true });
      const mean = (await sharp(t.getImage()).removeAlpha().stats()).channels.map((x) => x.mean);
      for (let i = 0; i < data.length; i++) data[i] = Math.min(255, data[i] * c[i % 3].mean / Math.max(20, mean[i % 3]));
      t.setImage(new Uint8Array(await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer()));
    }
    if (n === 'MI_Hair' || /MI_Hair_/.test(n)) t.setImage(await recolor(t.getImage(), cfg.dye.hair)).setMimeType('image/png');
    else if (/Eye/.test(n)) t.setImage(await recolor(t.getImage(), cfg.dye.eye)).setMimeType('image/png');
    else if (cfg.dye[n]) t.setImage(await recolor(t.getImage(), cfg.dye[n])).setMimeType('image/png');
    mat.setAlphaMode('OPAQUE');
  }
  // one joined primitive per material keeps draw calls low
  const groups = new Map();
  for (const n of root.listNodes()) if (n.getMesh()) {
    for (const p of n.getMesh().listPrimitives()) {
      const k = p.getMaterial(); if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(readPrimitive(p, ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0']));
    }
    n.dispose();
  }
  for (const [mat, list] of groups) {
    const total = list.reduce((a, g) => a + g.POSITION.length / 3, 0), j = {}; let off = 0; const idx = [];
    for (const k of Object.keys(list[0])) if (k !== 'indices') j[k] = new list[0][k].constructor(total * list[0][k].length / (list[0].POSITION.length / 3));
    for (const g of list) {
      for (const k of Object.keys(j)) j[k].set(g[k], off * (j[k].length / total));
      for (const i of g.indices) idx.push(i + off); off += g.POSITION.length / 3;
    }
    const part = /Ranger|Peasant/.test(mat.getName()) ? 0.45 : /Eye|Hair/.test(mat.getName()) ? 0.6 : 0.7;
    const geo = simplifyGeometry({ ...j, indices: Uint32Array.from(idx) }, part, 0.004);
    holder.addChild(doc.createNode(`${name}_${mat.getName()}`).setSkin(skin).setMesh(doc.createMesh(mat.getName()).addPrimitive(writePrimitive(doc, buffer, geo, mat))));
  }
  await doc.transform(prune(), dedup());
  await io.write(path.join(OUT, `${name}.glb`), doc);
  console.log(`character ${name}`);
}

// ---------------------------------------------------------------- animations
const CLIPS = {
  'quaternius-universal-animation-library/UAL1_Standard.glb': { Idle_Loop: 'idle', Walk_Loop: 'walk', Jog_Fwd_Loop: 'run', Sprint_Loop: 'sprint', Jump_Start: 'jumpStart', Jump_Loop: 'jumpLoop',
    Jump_Land: 'land', Swim_Fwd_Loop: 'swim', Swim_Idle_Loop: 'swimIdle', Push_Loop: 'push', Interact: 'interact', Spell_Simple_Shoot: 'cast', Dance_Loop: 'dance', Sitting_Enter: 'sitEnter', Sitting_Idle_Loop: 'sit',
    PickUp_Table: 'pickup', Fixing_Kneeling: 'kneel', Idle_Talking_Loop: 'talk', Spell_Simple_Idle_Loop: 'channel', Crouch_Idle_Loop: 'crouch' },
  'quaternius-universal-animation-library-2/UAL2_Standard.glb': { ClimbUp_1m: 'climbUp', Walk_Carry_Loop: 'carry', Yes: 'yes', Idle_Rail_Call: 'call', LayToIdle: 'wake', OverhandThrow: 'throw', NinjaJump_Idle_Loop: 'fall', Farm_PlantSeed: 'plant' },
};
async function buildAnimations() {
  let target;
  for (const [file, clips] of Object.entries(CLIPS)) {
    const [pack, f] = file.split('/');
    const doc = await io.read(await src(pack, f));
    for (const a of doc.getRoot().listAnimations()) {
      const id = clips[a.getName()];
      if (!id) { a.dispose(); continue; }
      a.setName(id);
      // The packs animate translations for the mannequin's proportions; only the pelvis and root should move ours.
      for (const c of a.listChannels()) if (c.getTargetPath() === 'scale' || (c.getTargetPath() === 'translation' && !/^(pelvis|root)$/i.test(c.getTargetNode().getName()))) c.dispose();
    }
    for (const n of doc.getRoot().listNodes()) if (n.getMesh()) n.dispose();
    for (const x of [...doc.getRoot().listSkins(), ...doc.getRoot().listMeshes(), ...doc.getRoot().listMaterials(), ...doc.getRoot().listTextures()]) x.dispose();
    if (!target) { target = doc; continue; }
    const before = new Map(target.getRoot().listNodes().map((n) => [n.getName(), n]));
    mergeDocuments(target, doc);
    const scenes = target.getRoot().listScenes(), extra = scenes[1];
    for (const a of target.getRoot().listAnimations()) for (const c of a.listChannels()) c.setTargetNode(before.get(c.getTargetNode().getName()));
    extra.listChildren().forEach((n) => { n.traverse((x) => x.dispose()); n.dispose(); }); extra.dispose();
  }
  const buffers = target.getRoot().listBuffers();
  for (const a of target.getRoot().listAccessors()) a.setBuffer(buffers[0]);
  buffers.slice(1).forEach((b) => b.dispose());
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
if (want('characters')) for (const [n, c] of Object.entries(CHARACTERS)) await buildCharacter(n, c);
if (want('animations')) await buildAnimations();
if (want('audio')) await buildAudio();
