// Server-sent sounds in the two Awakened attempts and the normal kill, recorded with the Scim recorder (schema 4). Ticks are relative to the boss's (12223) npc_spawn record, as in `vardorvisCapture.ts`. A1 is 20261128-190810-region-4405.jsonl, A2 20261128-191239-region-4405.jsonl and K the normal kill 20261128-185918-Vardorvis.jsonl. The recordings are private and stay out of the repository.
// A server sound is a `sound` record (SoundEffectPlayed, no source: bare and unpositioned) or an `area_sound` record with no source (positioned, with a range). Every `area_sound` with an NPC source is a frame sound the client plays from that NPC's sequence; those come from the cache (`extracted-frame-sounds.json`) and are not listed here.

/**
 * Each server sound's shape, the same on every record of it: `synth` is a bare `sound`, `area` an `area_sound` with that range in tiles. Delays are client cycles. The area sounds' tiles: 7139 on his south-west tile (140 of 151 plays on his tile in that tick's record, the rest a tile off across a move), 7154 on the player's tile in that tick's record (18 of 19, the other one tick later) and 7109 on the first spike tile of the landing, in record order (27 of 27).
 */
export const VARDORVIS_SERVER_SOUND_SHAPES = {
  565: { kind: 'synth', delayCycles: 0 },
  277: { kind: 'synth', delayCycles: 0 },
  2414: { kind: 'synth', delayCycles: 0 },
  3539: { kind: 'synth', delayCycles: 0 },
  3906: { kind: 'synth', delayCycles: 0 },
  4015: { kind: 'synth', delayCycles: 0 },
  7078: { kind: 'synth', delayCycles: 0 },
  7081: { kind: 'synth', delayCycles: 0 },
  7083: { kind: 'synth', delayCycles: 0 },
  7086: { kind: 'synth', delayCycles: 0 },
  7088: { kind: 'synth', delayCycles: 0 },
  7099: { kind: 'synth', delayCycles: 0 },
  7104: { kind: 'synth', delayCycles: 0 },
  7109: { kind: 'area', range: 10, delayCycles: 30 },
  7139: { kind: 'area', range: 10, delayCycles: 0 },
  7145: { kind: 'synth', delayCycles: 0 },
  7154: { kind: 'area', range: 10, delayCycles: 0 },
  7155: { kind: 'synth', delayCycles: 0 },
} as const;

export type VardorvisServerSoundId = keyof typeof VARDORVIS_SERVER_SOUND_SHAPES;

/**
 * Every tick of each server sound, one entry per play (7104 plays once per spore, so a tick can repeat). Only the ids the encounter emits are listed; the rest of the recordings' server sounds are the player's own (prayers, weapon, food, hitsplats, equipment, thrall) or 65535, an area sound with no sound id (-1) on each head's tile the tick after it spawns. A1 stops at tick 211: 211's 3539 and 7145 came after the teleport out (a second head and a spike landing whose spawn and graphics the recorder no longer saw).
 */
export const VARDORVIS_SERVER_SOUNDS: Record<
  'A1' | 'A2',
  Readonly<Record<VardorvisServerSoundId, readonly number[]>>
> = {
  A1: {
    565: [104, 155],
    277: [78, 182, 210],
    2414: [109],
    3539: [62, 93, 112, 128, 143, 163, 181, 211],
    3906: [20],
    4015: [65, 81, 96, 115, 131, 146, 166, 184, 185],
    7078: [29, 37, 45, 53, 61, 69, 77, 85, 93, 112, 120, 128, 136, 144, 163, 171, 179, 187, 197, 205],
    7081: [32, 204],
    7083: [29, 32, 187, 204],
    7086: [160],
    7088: [20],
    7099: [106, 157],
    7104: [108, 108, 108, 109, 159, 159, 160, 160, 161],
    7109: [49, 75, 101, 125, 151, 176, 178],
    7139: [
      20, 21, 24, 31, 52, 59, 64, 69, 77, 90, 92, 94, 98, 99, 106, 110, 112, 118, 126, 128, 134, 138, 146, 154, 155,
      158, 160, 162, 166, 170, 174, 177, 178, 182, 190, 194, 198, 202, 206,
    ],
    7145: [49, 75, 101, 125, 151, 176, 178, 211],
    7154: [46, 72, 98, 122, 173, 175, 208, 209],
    7155: [],
  },
  A2: {
    565: [160, 235],
    277: [150, 261, 271],
    2414: [165, 240],
    3539: [169, 184, 211, 225, 243, 260, 270],
    3906: [13],
    4015: [153, 172, 187, 214, 228, 246, 263, 264, 273, 274],
    7078: [
      22, 30, 38, 46, 54, 62, 70, 78, 86, 94, 102, 110, 118, 126, 134, 142, 150, 168, 176, 184, 192, 200, 208, 216, 224,
      243, 251, 259, 267, 275,
    ],
    7081: [42, 275],
    7083: [22, 42, 54, 216, 275, 282],
    7086: [],
    7088: [13],
    7099: [162, 237],
    7104: [164, 164, 164, 165, 239, 239, 239, 239, 240],
    7109: [42, 69, 95, 121, 147, 171, 197, 198, 226, 227, 251, 278, 279],
    7139: [
      13, 14, 18, 22, 26, 28, 34, 42, 50, 52, 54, 62, 66, 70, 72, 74, 78, 82, 86, 90, 94, 97, 98, 102, 108, 113, 114,
      118, 122, 125, 126, 130, 134, 138, 150, 154, 156, 161, 162, 166, 170, 174, 182, 186, 187, 190, 192, 194, 198, 210,
      211, 218, 232, 237, 238, 246, 250, 251, 254, 258, 261, 266, 274, 278,
    ],
    7145: [42, 69, 95, 121, 147, 171, 197, 198, 226, 227, 251, 278, 279],
    7154: [39, 118, 144, 168, 194, 195, 223, 224, 276],
    7155: [],
  },
};

/** The normal kill's Tendril wall: 7088 and 3906 on the first-hit tick, 7155 when the Tendrils go at kill + 5 (K 178 → 183). Neither Awakened attempt reached a kill. */
export const VARDORVIS_WALL_SOUNDS_K = {
  firstHit: 8,
  rise: [7088, 3906],
  kill: 178,
  fall: { tick: 183, id: 7155 },
} as const;

/**
 * Every tick on which Vardorvis took both a zero and a damage splat (heal splats left out), with his splats in record order and the plays of 7139 on it. A tick whose first splat is damage plays it once and a tick whose first splat is a zero plays nothing, however many damage splats follow. Ticks with only damage splats played it once each (A1 32, A2 49) and ticks with only zeros never (A1 6, A2 22).
 */
export const VARDORVIS_BOSS_HIT_SOUND_MIXED_TICKS: Record<
  'A1' | 'A2',
  readonly { tick: number; splats: readonly number[]; plays: 0 | 1 }[]
> = {
  A1: [
    { tick: 24, splats: [44, 0], plays: 1 },
    { tick: 41, splats: [0, 8], plays: 0 },
    { tick: 46, splats: [0, 15], plays: 0 },
    { tick: 52, splats: [37, 0], plays: 1 },
    { tick: 64, splats: [7, 0], plays: 1 },
    { tick: 82, splats: [0, 1], plays: 0 },
    { tick: 104, splats: [0, 18], plays: 0 },
    { tick: 122, splats: [0, 0, 22], plays: 0 },
    { tick: 143, splats: [0, 14], plays: 0 },
    { tick: 150, splats: [0, 4, 16], plays: 0 },
    { tick: 155, splats: [2, 0], plays: 1 },
    { tick: 160, splats: [43, 0], plays: 1 },
    { tick: 182, splats: [1, 0, 8], plays: 1 },
    { tick: 187, splats: [0, 21], plays: 0 },
    { tick: 198, splats: [3, 0, 16], plays: 1 },
  ],
  A2: [
    { tick: 13, splats: [3, 0], plays: 1 },
    { tick: 18, splats: [1, 16, 0], plays: 1 },
    { tick: 28, splats: [38, 0], plays: 1 },
    { tick: 34, splats: [2, 5, 0], plays: 1 },
    { tick: 39, splats: [0, 5], plays: 0 },
    { tick: 57, splats: [0, 1], plays: 0 },
    { tick: 72, splats: [20, 0], plays: 1 },
    { tick: 82, splats: [2, 2, 0], plays: 1 },
    { tick: 103, splats: [0, 1], plays: 0 },
    { tick: 108, splats: [37, 0], plays: 1 },
    { tick: 113, splats: [10, 0], plays: 1 },
    { tick: 119, splats: [0, 22], plays: 0 },
    { tick: 130, splats: [3, 0, 0], plays: 1 },
    { tick: 146, splats: [0, 45, 23], plays: 0 },
    { tick: 151, splats: [0, 12], plays: 0 },
    { tick: 156, splats: [28, 0], plays: 1 },
    { tick: 166, splats: [3, 0, 4], plays: 1 },
    { tick: 182, splats: [2, 9, 0], plays: 1 },
    { tick: 192, splats: [37, 0], plays: 1 },
    { tick: 203, splats: [0, 6], plays: 0 },
    { tick: 211, splats: [46, 0], plays: 1 },
    { tick: 232, splats: [21, 0], plays: 1 },
    { tick: 242, splats: [0, 0, 12], plays: 0 },
    { tick: 269, splats: [0, 10], plays: 0 },
  ],
};
