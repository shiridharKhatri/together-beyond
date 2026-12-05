export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const PATCH_MS = 50;
export const PROTOCOL_VERSION = 2;
export const SAVE_VERSION = 1;

export const CHARACTERS = ['luna', 'sol'];
export const BTN = { JUMP: 1, SPRINT: 2, INTERACT: 4, ABILITY: 8, ABILITY2: 16, COOP: 32 };
export const MODE = { WALK: 0, CLIMB: 1, SWIM: 2 };

export const MOVE = {
  radius: 0.32, height: 1.74, offset: 0.02,
  walk: 2.4, run: 5.4, sprint: 7.8, swim: 3.4, climb: 2.4, carry: 3.6,
  accelGround: 46, accelSprint: 13, decelGround: 52, accelAir: 22, decelAir: 4,
  gravity: 24, fallGravity: 30, terminal: 32, jump: 9.2, jumpCut: 0.5,
  coyoteTicks: 8, jumpBufferTicks: 8,
  maxSlope: 48, stepHeight: 0.38, snap: 0.32,
};

// You have to walk up to a thing to use a power on it. Level data widens the range only where the target is out over water or a gorge.
// Which ability each character casts on each button. Neither set overlaps the other.
export const ABILITIES = {
  luna: {
    primary: { verbs: ['freeze', 'crystal'], name: 'Frostlight', does: 'Freezes water and lights crystals', cooldown: 0.8, range: 4.5 },
    secondary: { verbs: ['reveal', 'slow'], name: 'Stillness', does: 'Reveals hidden runes and slows moving things', cooldown: 1.5, range: 4.5 },
  },
  sol: {
    primary: { verbs: ['grow'], name: 'Greenheart', does: 'Grows roots, vines and giant mushrooms', cooldown: 0.8, range: 4.5 },
    secondary: { verbs: ['power', 'move'], name: 'Kindle', does: 'Wakes old engines and standing stones', cooldown: 1.0, range: 4.5 },
  },
};
export const FLOE = { max: 3, life: 10, half: [1.3, 0.16, 1.3], reach: 5.5 };
export const INTERACT_RANGE = 1.9;
export const EMOTES = ['wave', 'laugh', 'cheer', 'dance', 'sit'];
export const QUICK_MESSAGES = ['Over here!', 'Wait for me', 'Ready?', 'Now!', 'Your turn', 'Nice one!', 'Look at this', 'Try again'];
