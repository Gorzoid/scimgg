// Interface 833, the Strangle, as cache 2772 defines it and as the recorder saw it drawn.
//
// STRANGLE_INTERFACE_833 is decoded from the pinned cache (OpenRS2 2772, build 242; index 3, group 833, files 0 to 11) by an IF3 reader written for this task. The IF3 field layout was learned from RuneLite's BSD-2 `cache/src/main/java/net/runelite/cache/definitions/loaders/InterfaceLoader.java` at ba34df51158d41e86365be1250ae018e62b96d14 (license checked at that revision). Every file decoded to its last byte. Only the fields the overlay depends on are kept. `zoom`, the rotations and `orthographic` are the model component's fields; `anim` is the cache default, which the server replaces from the open (see STRANGLE_WIDGET_TIMELINES).
//
// STRANGLE_WIDGET_TIMELINES is extracted from the widget records of all six recorded Strangles: A1 (20261128-190810-region-4405.jsonl, opens at cycles 17359 and 18889), A2 (20261128-191239-region-4405.jsonl, 33633 and 35884) and the normal-mode kill (20261128-185918-Vardorvis.jsonl, 7068 and 9139). Cycles are client cycles since the open. `resolve` is the cycle of the tick the Strangle was cleared or failed. The recordings are private and stay out of the repository.

export const STRANGLE_INTERFACE_833 = [
  { id: 0, type: 0, parent: -1, hidden: false },
  { id: 1, type: 0, parent: 0, hidden: false, noClickThrough: true },
  {
    id: 2,
    type: 6,
    parent: 0,
    hidden: false,
    model: 48284,
    zoom: 220,
    rotationX: 0,
    rotationY: 0,
    rotationZ: 0,
    offsetX: 0,
    offsetY: 0,
    orthographic: true,
    anim: 10371,
    actions: [],
    listeners: 0,
  },
  { id: 3, type: 0, parent: 0, hidden: false, noClickThrough: false },
  {
    id: 4,
    type: 6,
    parent: 0,
    hidden: false,
    model: 48281,
    zoom: 220,
    rotationX: 0,
    rotationY: 0,
    rotationZ: 0,
    offsetX: 0,
    offsetY: 0,
    orthographic: true,
    anim: 10368,
    actions: [],
    listeners: 0,
  },
  { id: 5, type: 0, parent: 3, hidden: false, width: 240, height: 144 },
  ...[6, 7, 8, 9, 10, 11].map((id) => ({
    id,
    type: 6,
    parent: 5,
    hidden: true,
    width: 48,
    height: 48,
    model: 48285,
    zoom: 1400,
    rotationX: 0,
    rotationY: 0,
    rotationZ: 0,
    offsetX: 0,
    offsetY: 0,
    orthographic: false,
    anim: -1,
    actions: ['Destroy'],
    listeners: 0,
  })),
] as const;

/** Per Strangle: the frame's sequence switches (component 2's, component 4's), the spores' (each visible spore), and the close. */
export const STRANGLE_WIDGET_TIMELINES = [
  {
    name: 'A1 17359',
    resolve: 90,
    close: 120,
    frame: [
      [0, 10370, 10367],
      [31, 10371, 10368],
      [90, 10372, 10369],
    ],
  },
  {
    name: 'A1 18889',
    resolve: 90,
    close: 121,
    frame: [
      [0, 10370, 10367],
      [31, 10371, 10368],
      [90, 10372, 10369],
    ],
  },
  {
    name: 'A2 33633',
    resolve: 90,
    close: 121,
    frame: [
      [0, 10370, 10367],
      [31, 10371, 10368],
      [91, 10372, 10369],
    ],
  },
  {
    name: 'A2 35884',
    resolve: 90,
    close: 120,
    frame: [
      [0, 10370, 10367],
      [31, 10371, 10368],
      [90, 10372, 10369],
    ],
  },
  {
    name: 'normal 7068',
    resolve: 90,
    close: 120,
    frame: [
      [0, 10370, 10367],
      [31, 10371, 10368],
      [91, 10372, 10369],
    ],
  },
  {
    name: 'normal 9139',
    resolve: 120,
    close: 150,
    frame: [
      [0, 10370, 10367],
      [31, 10371, 10368],
      [120, 10372, 10369],
    ],
  },
] as const;

/** Every visible spore of all six: 10373 from the open, 10374 from 17, and 10375 from the cycle after its Destroy click until it is hidden 17 cycles later. */
export const SPORE_WIDGET_TIMELINE = {
  appear: [0, 10373],
  idle: [17, 10374],
  destroy: 10375,
  hiddenAfter: 17,
} as const;

/**
 * Every Destroy press of the six Strangles above and the two of a later normal-mode kill (20261129-142100-region-4405.jsonl, revision 243, opens at cycles 4912 and 6983), from the click records, interface 833's widget records and the sound records. Each row is `[press, component, start, hidden, sound]`: the press's cycle since the open, the spore's component (6 to 11), and the cycles from the press to the spore's switch to 10375, to its hiding, and to sound 7104, each null when it did not come (a press on a spore already fading starts nothing and plays nothing; a spore still fading when the interface closed was never hidden). `resolve` is as in STRANGLE_WIDGET_TIMELINES, and `close` is the interface's close since the open.
 */
export const SPORE_PRESSES = [
  {
    name: 'A1 17359',
    resolve: 90,
    close: 120,
    presses: [
      [31, 11, 1, 18, 0],
      [49, 10, 1, 18, 0],
      [58, 8, 1, 18, 0],
      [66, 9, 1, 18, 0],
    ],
  },
  {
    name: 'A1 18889',
    resolve: 90,
    close: 121,
    presses: [
      [34, 7, 1, 18, 0],
      [44, 9, 1, 18, 0],
      [53, 9, null, 9, null],
      [61, 11, 1, 18, 0],
      [78, 8, 1, 18, 0],
      [105, 10, 1, null, 0],
    ],
  },
  {
    name: 'A2 33633',
    resolve: 90,
    close: 121,
    presses: [
      [39, 11, 1, 18, 0],
      [48, 8, 1, 18, 0],
      [57, 9, 1, 18, 0],
      [67, 10, 1, 18, 0],
    ],
  },
  {
    name: 'A2 35884',
    resolve: 90,
    close: 120,
    presses: [
      [32, 9, 1, 18, 0],
      [40, 10, 1, 18, 0],
      [49, 11, 1, 18, 0],
      [57, 8, 1, 18, 0],
      [68, 7, 1, 18, 0],
    ],
  },
  {
    name: 'normal 7068',
    resolve: 90,
    close: 120,
    presses: [
      [36, 10, 1, 18, 0],
      [45, 9, 1, 18, 0],
      [53, 11, 1, 18, 0],
      [63, 8, 1, 18, 0],
    ],
  },
  {
    name: 'normal 9139',
    resolve: 120,
    close: 150,
    presses: [
      [42, 8, 1, 18, 0],
      [54, 11, 1, 18, 0],
      [65, 10, 1, 18, 0],
      [79, 10, null, 4, null],
      [88, 9, 1, 18, 0],
      [99, 7, 1, 18, 0],
    ],
  },
  {
    name: 'normal 4912',
    resolve: 90,
    close: 120,
    presses: [
      [35, 9, 1, 18, 0],
      [44, 8, 1, 18, 0],
      [54, 10, 1, 18, 0],
      [68, 11, 1, 18, 0],
    ],
  },
  {
    name: 'normal 6983',
    resolve: 120,
    close: 149,
    presses: [
      [38, 9, 1, 18, 0],
      [54, 7, 1, 18, 0],
      [74, 11, 1, 18, 0],
      [84, 8, 1, 18, 0],
      [98, 10, 1, 18, 0],
    ],
  },
] as const;

/**
 * Every recorded Strangle's Destroy presses and the server tick each one landed on: the four Awakened ones (A1, A2), the two of the normal-mode kill 20261128-185918-Vardorvis.jsonl, the two of 20261129-142100-region-4405.jsonl, and the ten of the earlier normal-mode recordings 20261128-180338, 183900, 184011, 184144 and 184311 (all `-Vardorvis.jsonl`, which keep the click and varbit records but no widget or mouse records). Cycles are client cycles since the open. `spores` is the number of spore varbits (15071 to 15075) set on the open, and the spores are the last `spores` components (component 11 - i holds varbit 15071 + i, matched over every press). `ticks` are the cycles of the first five tick records after the open: tick `i` since the open is `ticks[i - 1]`. Each press is `[press, component, landed]`: its cycle, the spore's component (6 to 11) and the tick since the open its varbit cleared, null for a second press on a spore or one that never cleared (A1 18889's press on component 10 came after its failure, which resets the varbits). `resolved` is the tick since the open of the escape or failure message.
 */
export const STRANGLE_DESTROY_TIMELINES = [
  {
    name: 'normal 20261128-180338 11084',
    spores: 4,
    ticks: [30, 60, 90, 120, 150],
    resolved: 3,
    escaped: true,
    presses: [
      [40, 8, 2],
      [52, 10, 2],
      [60, 11, 3],
      [71, 9, 3],
    ],
  },
  {
    name: 'normal 20261128-180338 12494',
    spores: 5,
    ticks: [30, 60, 90, 120, 150],
    resolved: 4,
    escaped: true,
    presses: [
      [38, 8, 2],
      [48, 10, 2],
      [60, 10, null],
      [81, 11, 3],
      [94, 7, 4],
      [105, 9, 4],
    ],
  },
  {
    name: 'normal 20261128-180338 15794',
    spores: 4,
    ticks: [31, 61, 90, 121, 150],
    resolved: 4,
    escaped: true,
    presses: [
      [53, 10, 2],
      [70, 8, 3],
      [84, 9, 3],
      [95, 11, 4],
    ],
  },
  {
    name: 'normal 20261128-180338 19185',
    spores: 4,
    ticks: [29, 60, 90, 120, 150],
    resolved: 3,
    escaped: true,
    presses: [
      [36, 10, 2],
      [47, 11, 2],
      [57, 8, 3],
      [66, 9, 3],
    ],
  },
  {
    name: 'normal 20261128-180338 22305',
    spores: 5,
    ticks: [30, 60, 90, 121, 150],
    resolved: 3,
    escaped: true,
    presses: [
      [41, 11, 2],
      [51, 10, 2],
      [60, 7, 3],
      [71, 9, 3],
      [79, 8, 3],
    ],
  },
  {
    name: 'normal 20261128-183900 32840',
    spores: 4,
    ticks: [30, 60, 90, 120, 150],
    resolved: 3,
    escaped: true,
    presses: [
      [37, 8, 2],
      [46, 11, 2],
      [54, 10, 2],
      [64, 9, 3],
    ],
  },
  {
    name: 'normal 20261128-184011 36201',
    spores: 4,
    ticks: [30, 59, 90, 120, 150],
    resolved: 3,
    escaped: true,
    presses: [
      [42, 9, 2],
      [50, 8, 2],
      [58, 10, 3],
      [67, 11, 3],
    ],
  },
  {
    name: 'normal 20261128-184144 39441',
    spores: 4,
    ticks: [30, 60, 90, 120, 150],
    resolved: 3,
    escaped: true,
    presses: [
      [33, 11, 2],
      [44, 8, 2],
      [52, 9, 2],
      [61, 10, 3],
    ],
  },
  {
    name: 'normal 20261128-184144 40551',
    spores: 5,
    ticks: [30, 60, 90, 120, 150],
    resolved: 4,
    escaped: true,
    presses: [
      [43, 8, 2],
      [52, 11, 2],
      [61, 10, 3],
      [70, 7, 3],
      [103, 9, 4],
    ],
  },
  {
    name: 'normal 20261128-184311 44752',
    spores: 4,
    ticks: [30, 60, 90, 121, 150],
    resolved: 3,
    escaped: true,
    presses: [
      [36, 11, 2],
      [46, 9, 2],
      [54, 8, 2],
      [63, 10, 3],
      [71, 10, null],
    ],
  },
  {
    name: 'normal 20261128-185918 7068',
    spores: 4,
    ticks: [30, 60, 91, 120, 151],
    resolved: 3,
    escaped: true,
    presses: [
      [36, 10, 2],
      [45, 9, 2],
      [53, 11, 2],
      [63, 8, 3],
    ],
  },
  {
    name: 'normal 20261128-185918 9139',
    spores: 5,
    ticks: [30, 60, 90, 120, 150],
    resolved: 4,
    escaped: true,
    presses: [
      [42, 8, 2],
      [54, 11, 2],
      [65, 10, 3],
      [79, 10, null],
      [88, 9, 4],
      [99, 7, 4],
    ],
  },
  {
    name: 'A1 17359',
    spores: 4,
    ticks: [30, 60, 90, 120, 150],
    resolved: 3,
    escaped: true,
    presses: [
      [31, 11, 2],
      [49, 10, 2],
      [58, 8, 3],
      [66, 9, 3],
    ],
  },
  {
    name: 'A1 18889',
    spores: 5,
    ticks: [30, 60, 90, 121, 151],
    resolved: 3,
    escaped: false,
    presses: [
      [34, 7, 2],
      [44, 9, 2],
      [53, 9, null],
      [61, 11, 3],
      [78, 8, 3],
      [105, 10, null],
    ],
  },
  {
    name: 'A2 33633',
    spores: 4,
    ticks: [30, 61, 91, 121, 151],
    resolved: 3,
    escaped: true,
    presses: [
      [39, 11, 2],
      [48, 8, 2],
      [57, 9, 3],
      [67, 10, 3],
    ],
  },
  {
    name: 'A2 35884',
    spores: 5,
    ticks: [30, 60, 90, 120, 150],
    resolved: 3,
    escaped: true,
    presses: [
      [32, 9, 2],
      [40, 10, 2],
      [49, 11, 2],
      [57, 8, 3],
      [68, 7, 3],
    ],
  },
  {
    name: 'normal 20261129-142100 4912',
    spores: 4,
    ticks: [30, 60, 91, 120, 150],
    resolved: 3,
    escaped: true,
    presses: [
      [35, 9, 2],
      [44, 8, 2],
      [54, 10, 2],
      [68, 11, 3],
    ],
  },
  {
    name: 'normal 20261129-142100 6983',
    spores: 5,
    ticks: [29, 59, 89, 119, 149],
    resolved: 4,
    escaped: true,
    presses: [
      [38, 9, 2],
      [54, 7, 2],
      [74, 11, 3],
      [84, 8, 3],
      [98, 10, 4],
    ],
  },
] as const;

/**
 * The two recorded "Attack Vardorvis" entries chosen with the mouse inside a standing spore's box on the open tick, both while it faded in. The recorder keeps only chosen menu entries, so these may be left clicks or entries from a menu opened before the open. The policy reads them as the latter, as the game view is blocked while the interface is open (docs/encounters/vardorvis-policy.md#spore-clicks). `[name, cycle since the open, component, mouse]`, from the click records and interface 833's canvas positions (A1 18889's component 8 at 499, 306 and A2 33633's component 11 at 332, 304, each 48×48). No other click on the open tick fell inside a spore's box.
 */
export const SPORE_BOX_SCENE_CLICKS = [
  { name: 'A1 18889', cycle: 11, component: 8, mouse: [501, 348], option: 'Attack' },
  { name: 'A2 33633', cycle: 16, component: 11, mouse: [346, 329], option: 'Attack' },
] as const;
