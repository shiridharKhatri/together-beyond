// Declarative list of every remote asset the current chapter needs.
// Licences were read from each source page; the downloader re-checks them where the page exposes them.
const quaternius = (slug, name, extract) => ({
  id: `quaternius-${slug}`, provider: 'itch', user: 'quaternius', slug, name,
  author: 'Quaternius', license: 'CC0-1.0', attribution: 'Not required (credited anyway)',
  source: `https://quaternius.itch.io/${slug}`, uploadMatch: /\[Standard\]\.zip$/, maxBytes: 400e6, extract,
});
const kaykit = (slug, name) => ({ id: `kaykit-${slug}`, provider: 'itch', user: 'kaylousberg', slug, name, author: 'Kay Lousberg', license: 'CC0-1.0', attribution: 'Not required (credited anyway)', source: `https://kaylousberg.itch.io/${slug}`, uploadMatch: /^Free/, maxBytes: 100e6 });
const polyTexture = (asset, res = '1k') => ({
  id: `polyhaven-${asset}`, provider: 'polyhaven', kind: 'texture', asset, res, name: asset,
  author: 'Poly Haven', license: 'CC0-1.0', attribution: 'Not required (credited anyway)',
  source: `https://polyhaven.com/a/${asset}`, maxBytes: 20e6,
});
const oga = (slug, author, file, extract) => ({
  id: `oga-${slug}`, provider: 'opengameart', slug, name: slug, author, file,
  license: 'CC0-1.0', attribution: 'Not required (credited anyway)',
  source: `https://opengameart.org/content/${slug}`, maxBytes: 120e6, extract,
});

export const SOURCES = [
  quaternius('stylized-nature-megakit', 'Stylized Nature MegaKit'),
  quaternius('medieval-village-megakit', 'Medieval Village MegaKit'),
  quaternius('fantasy-props-megakit', 'Fantasy Props MegaKit'),

  kaykit('kaykit-adventurers', 'KayKit Adventurers 2.0'),
  { id: 'cmu-mocap', provider: 'cmu', name: 'CMU Graphics Lab Motion Capture Database', author: 'Carnegie Mellon University Graphics Lab', license: 'LicenseRef-CMU-mocap', attribution: 'The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.', source: 'http://mocap.cs.cmu.edu/faqs.php', subjects: ['22', '60', '61'], takes: ['22_08', '60_01', '61_01'], maxBytes: 4e6 },
  kaykit('kaykit-character-animations', 'KayKit Character Animations'),

  { id: 'polyhaven-hdri-sky', provider: 'polyhaven', kind: 'hdri', asset: 'qwantani_morning_puresky', res: '1k',
    name: 'Qwantani Morning (Pure Sky)', author: 'Poly Haven', license: 'CC0-1.0', attribution: 'Not required (credited anyway)',
    source: 'https://polyhaven.com/a/qwantani_morning_puresky', maxBytes: 20e6 },
  ...['forest_ground_04', 'grass_path_3', 'mossy_rock', 'rock_face_03', 'brown_mud_leaves_01', 'mossy_stone_wall',
    'large_sandstone_blocks_01', 'leafy_grass'].map((a) => polyTexture(a)),

  oga('50-rpg-sound-effects', 'Kenney', 'RPGsounds_Kenney.zip'),
  oga('interface-sounds', 'Kenney', 'kenney_interfaceSounds.zip'),
  oga('85-short-music-jingles', 'Kenney', 'jingleSounds_Kenney.zip'),
  oga('80-cc0-rpg-sfx', 'rubberduck', '80-CC0-RPG-SFX_0.zip'),
  oga('100-cc0-sfx-2', 'rubberduck', 'sfx_100_v2.zip'),
  oga('forest-ambience', 'TinyWorlds', 'Forest_Ambience.mp3'),
  oga('park-ambiences', 'Thimras', 'park_ambience_river.wav'),
  oga('nhfea-sound', 'Roars Games', 'sound.zip'),
  oga('loopable-dungeon-ambience', 'JaggedStone', 'dungeon_ambient_1_0.ogg'),
  oga('mild-wind-background-noise', 'Bashar3A', 'wind%20background%20noise%202.wav'),
  oga('freeze-spell-0', 'artisticdude', 'freeze.wav'),
  oga('stone-door', 'bonebrah', 'stone_door.ogg'),
  oga('water-splash-and-sand-footsteps', 'Peludo', 'splash1_0.wav'),
  oga('beautiful-forest-orchestra', 'nene', 'beautiful_forest_16bit_44.1khz_1.ogg'),
  oga('the-field-of-dreams', 'pauliuw', 'the_field_of_dreams.mp3'),
  oga('contemplation-0', 'Joth', 'Contemplation.mp3'),
  oga('at-home-orchestral', 'Wolfgang_', 'cinematic-calm.wav'),
];
