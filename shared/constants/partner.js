/**
 * Everything two travellers can do together. Distances in metres, times in seconds.
 *   scene   both walk to their marks, then a choreographed moment plays. `loop` scenes last until someone moves.
 *   travel  one leads and the other goes along, for as long as they like.
 *   assist  one helps the other over or down something.
 */
export const PARTNER = {
  hands: { type: 'travel', label: 'Hold hands', ask: 'wants to hold hands', enter: 0.35, exit: 0.3 },
  hug: { type: 'scene', label: 'Hug', ask: 'would like a hug', dist: 1.1, close: 0.5, from: 0.45, to: 0.95, back: 3.35, duration: 3.9 },
  kiss: { type: 'scene', label: 'Kiss', ask: 'wants to give you a little kiss', dist: 1.1, close: 0.88, from: 0.5, to: 1, back: 2.7, duration: 3.3 },
  dance: { type: 'scene', label: 'Dance', ask: 'asks you to dance', loop: true, room: 1.5 },
  highfive: { type: 'scene', label: 'High five', ask: 'offers a high five', dist: 0.99, duration: 1.35 },
  celebrate: { type: 'scene', label: 'Celebrate', ask: 'wants to celebrate', dist: 1, duration: 2.8 },
  sit: { type: 'scene', label: 'Sit together', ask: 'wants to sit with you', dist: 0.95, beside: true, loop: true, duration: 1.5 },
  piggyback: { type: 'travel', label: 'Piggyback', ask: 'offers you a piggyback ride', enter: 1.05, exit: 0.75, dist: 0.95 },
  carry: { type: 'travel', label: 'Carry', ask: 'wants to carry you', enter: 1.1, exit: 0.85, dist: 0.88 },
  climb: { type: 'assist', label: 'Help climb', ask: 'offers to help you up', duration: 2.2 },
  catch: { type: 'assist', label: 'Catch', ask: 'is ready to catch you', enter: 0.5 },
};
export const PARTNER_KINDS = Object.keys(PARTNER);
export const PARTNER_RULES = {
  near: 3.4, forget: 7, askTicks: 60 * 12, approachTicks: 60 * 6, settleTicks: 14, afterNo: 60 * 3,
  side: 1.04, letGo: 1.75, climbMin: 0.9, climbMax: 2.5, catchMax: 9, catchReach: 6,
};
/** How a leader moves. Two people are slower and heavier than one. */
export const LOADS = {
  hands: { walk: 2.2, run: 4.5, sprint: 5.7, jump: 1, turn: 0.085 },
  piggyback: { walk: 2, run: 3.9, sprint: 4.9, jump: 0.72, turn: 0.11, height: 2.36, loaded: true },
  carry: { walk: 1.9, run: 3.4, sprint: 4.2, jump: 0, turn: 0.085, height: 1.74, radius: 0.46, loaded: true },
};
export const PARTNER_WHY = {
  far: 'Too far apart', level: 'Stand on the same level', busy: 'One of you is busy', ground: 'Both need firm ground', water: 'Not in the water', platform: 'Not on a moving platform', room: 'Not enough room here', height: 'Not enough headroom', ledge: 'No ledge in reach here', above: 'Your partner has to be higher up', hands: 'Put the stone down first', soon: 'Give them a moment',
};
