// Which downloaded recordings become which game sounds, and how they are trimmed and levelled.
const kenneyRpg = (n) => ['oga-50-rpg-sound-effects', `${n}.ogg`], ui = (n) => ['oga-interface-sounds', `${n}.ogg`];
const rd2 = (n) => ['oga-100-cc0-sfx-2', `sfx100v2_${n}.ogg`], rpg = (n) => ['oga-80-cc0-rpg-sfx', `${n}.ogg`];
const jingle = (n) => ['oga-85-short-music-jingles', `jingles_${n}.ogg`], nh = (n) => ['oga-nhfea-sound', `${n}.wav`];
const clip = (out, [pack, file], o = {}) => ({ out, pack, file, mono: true, ...o });
export const AUDIO = [
  clip('music/menu.mp3', ['oga-the-field-of-dreams', 'the_field_of_dreams.mp3'], { mono: false, lufs: -18 }),
  clip('music/explore.mp3', ['oga-beautiful-forest-orchestra', 'beautiful_forest_16bit_44.1khz_1.ogg'], { mono: false, lufs: -18 }),
  clip('music/puzzle.mp3', ['oga-contemplation-0', 'Contemplation.mp3'], { mono: false, lufs: -19 }),
  clip('music/cinematic.mp3', ['oga-at-home-orchestral', 'cinematic-calm.wav'], { mono: false, lufs: -18 }),
  clip('ambience/forest.mp3', ['oga-forest-ambience', 'Forest_Ambience.mp3'], { mono: false, duration: 44, loopFade: 4, lufs: -24 }),
  clip('ambience/wind.mp3', ['oga-mild-wind-background-noise', 'wind_background_noise_2.wav'], { mono: false, duration: 44, loopFade: 5, lufs: -26 }),
  clip('ambience/cave.mp3', ['oga-loopable-dungeon-ambience', 'dungeon_ambient_1_0.ogg'], { mono: false, lufs: -24 }),
  clip('ambience/river.mp3', ['oga-park-ambiences', 'park_ambience_river.wav'], { start: 60, duration: 24, loopFade: 4, lufs: -22 }),
  clip('ambience/waterfall.mp3', nh('as_r_waterfall'), { duration: 11, loopFade: 2, lufs: -20 }),
  ...[0, 1, 2, 3].map((i) => clip(`footsteps/grass${i}.mp3`, kenneyRpg(`footstep0${i}`))),
  ...[1, 2].map((i) => clip(`footsteps/stone${i - 1}.mp3`, rd2(`footstep_0${i}`))),
  ...[5, 6].map((i, k) => clip(`footsteps/stone${k + 2}.mp3`, kenneyRpg(`footstep0${i}`))),
  ...[1, 2, 3, 4].map((i) => clip(`footsteps/wood${i - 1}.mp3`, rd2(`footstep_wood_0${i}`))),
  ...[1, 2, 3].map((i) => clip(`footsteps/water${i - 1}.mp3`, rd2(`footstep_wet_0${i}`))),
  clip('effects/jump.mp3', rd2('air_02'), { duration: 0.6 }), clip('effects/land.mp3', kenneyRpg('cloth1')), clip('effects/bounce.mp3', ui('pluck_002')),
  clip('effects/splash.mp3', ['oga-water-splash-and-sand-footsteps', 'splash1_0.wav'], { duration: 1.6 }),
  clip('effects/freeze.mp3', ['oga-freeze-spell-0', 'freeze.wav']), clip('effects/thaw.mp3', rd2('glass_01')),
  clip('effects/grow.mp3', rpg('spell_01')), clip('effects/wither.mp3', rd2('wood_02')), clip('effects/crystal.mp3', rpg('spell_02')),
  clip('effects/reveal.mp3', nh('as_h_teleport')), clip('effects/power.mp3', rd2('switch_02')), clip('effects/fizzle.mp3', ui('error_004')),
  clip('effects/gate.mp3', ['oga-stone-door', 'stone_door.ogg']), clip('effects/rumble.mp3', nh('as_r_quake')), clip('effects/machine.mp3', rd2('loop_machine_01'), { duration: 7.4, loopFade: 1, lufs: -24 }),
  clip('effects/plateDown.mp3', rd2('stones_01')), clip('effects/plateUp.mp3', rd2('stones_03')), clip('effects/lever.mp3', rd2('switch_01')),
  clip('effects/pickup.mp3', kenneyRpg('cloth3')), clip('effects/collect.mp3', rpg('item_gem_04')), clip('effects/rune.mp3', ui('bong_001')), clip('effects/wrong.mp3', ui('error_006')),
  clip('effects/solved.mp3', jingle('STEEL07'), { mono: false }), clip('effects/checkpoint.mp3', jingle('STEEL10'), { mono: false }), clip('effects/chapter.mp3', jingle('PIZZA07'), { mono: false }),
  clip('effects/ping.mp3', ui('question_001')), clip('effects/emote.mp3', ui('pluck_001')), clip('effects/respawn.mp3', nh('as_h_teleport')),
  clip('ui/hover.mp3', ui('tick_002')), clip('ui/click.mp3', ui('select_002')), clip('ui/back.mp3', ui('back_002')), clip('ui/confirm.mp3', ui('confirmation_002')), clip('ui/ready.mp3', ui('confirmation_001')),
];
