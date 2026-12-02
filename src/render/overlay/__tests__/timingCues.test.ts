// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { TimingCueOverlay } from '../../core/commands';
import {
  buildTimingCueTileHighlights,
  computeApproachCircleGeometry,
  computeTickCounterPresentation,
  MAX_VISIBLE_TIMING_CUES,
  renderTimingCuesDom,
  selectVisibleTimingCues,
  type TutorialTimingCue,
} from '../timingCues';

describe('tutorial timing cues', () => {
  const sampleCues: TutorialTimingCue[] = [
    {
      id: 'c1',
      target: { kind: 'npc', actorId: 'olm-right-claw' },
      dueTick: 5,
      leadTicks: 4,
      label: 'Hit Mage',
      tone: 'attack',
    },
    { id: 'c2', target: { kind: 'tile', tile: [37, 45] }, dueTick: 6, leadTicks: 4, label: 'Mage Mid', tone: 'move' },
    { id: 'c3', target: { kind: 'tile', tile: [37, 43] }, dueTick: 7, leadTicks: 4, label: 'Mage Back', tone: 'move' },
    { id: 'c4', target: { kind: 'tile', tile: [37, 38] }, dueTick: 8, leadTicks: 4, label: 'Pinky', tone: 'move' },
    { id: 'c5', target: { kind: 'tile', tile: [37, 45] }, dueTick: 9, leadTicks: 4, label: 'Mage Mid 2', tone: 'move' },
  ];

  it('caps simultaneous visible cues to at most 3 and orders soonest first', () => {
    const visible = selectVisibleTimingCues(sampleCues, 5);
    expect(visible).toHaveLength(MAX_VISIBLE_TIMING_CUES);
    expect(visible.map((c) => [c.id, c.order])).toEqual([
      ['c1', 1],
      ['c2', 2],
      ['c3', 3],
    ]);
  });

  it('deduplicates repeated targets keeping the earliest dueTick', () => {
    const dupes: TutorialTimingCue[] = [
      { id: 'late', target: { kind: 'tile', tile: [37, 45] }, dueTick: 8, leadTicks: 4, tone: 'move' },
      { id: 'early', target: { kind: 'tile', tile: [37, 45] }, dueTick: 6, leadTicks: 4, tone: 'move' },
      { id: 'other', target: { kind: 'tile', tile: [37, 43] }, dueTick: 7, leadTicks: 4, tone: 'move' },
    ];
    const visible = selectVisibleTimingCues(dupes, 5);
    expect(visible.map((c) => c.id)).toEqual(['early', 'other']);
  });

  it('builds synthetic tile highlights only for tile targets inside the 3-cue cap', () => {
    const markers = buildTimingCueTileHighlights(sampleCues, 5);
    // c1 is an NPC, c2 and c3 are tiles; c4 is dropped by the 3-target cap.
    expect(markers).toHaveLength(2);
    expect(markers.map((m) => [m.x, m.y])).toEqual([
      [37, 45],
      [37, 43],
    ]);
  });

  it('computes tick counter countdown and emerald click-now state', () => {
    const base: TimingCueOverlay = {
      key: 'k',
      screenX: 100,
      screenY: 100,
      remainingTicks: 3,
      leadTicks: 4,
      style: 'tick-counter',
      tone: 'move',
      order: 1,
      label: 'Mage Mid',
    };
    expect(computeTickCounterPresentation(base)).toMatchObject({ text: '3', isNow: false });
    expect(computeTickCounterPresentation({ ...base, remainingTicks: 1.2 })).toMatchObject({ text: '2', isNow: false });
    expect(computeTickCounterPresentation({ ...base, remainingTicks: 0.6 })).toMatchObject({ text: '1', isNow: false });
    expect(computeTickCounterPresentation({ ...base, remainingTicks: 0.1 })).toMatchObject({
      text: '0',
      isNow: true,
      accentColor: '#4ADE80',
    });
  });

  it('shrinks the Osu-style approach circle smoothly into the inner ring as remainingTicks -> 0', () => {
    const base: TimingCueOverlay = {
      key: 'k',
      screenX: 100,
      screenY: 100,
      remainingTicks: 4,
      leadTicks: 4,
      style: 'approach-circle',
      tone: 'attack',
      order: 1,
    };
    const far = computeApproachCircleGeometry({ ...base, remainingTicks: 4 });
    const mid = computeApproachCircleGeometry({ ...base, remainingTicks: 2 });
    const near = computeApproachCircleGeometry({ ...base, remainingTicks: 0.5 });
    const now = computeApproachCircleGeometry({ ...base, remainingTicks: 0 });

    expect(far.outerRadiusPx).toBeGreaterThan(mid.outerRadiusPx);
    expect(mid.outerRadiusPx).toBeGreaterThan(near.outerRadiusPx);
    expect(near.outerRadiusPx).toBeGreaterThan(now.outerRadiusPx);
    expect(now.outerRadiusPx).toBeCloseTo(now.innerRadiusPx, 5);
    expect(now.isNow).toBe(true);
  });

  it('renders and switches cleanly between tick-counter and approach-circle DOM layers (<= 3 nodes)', () => {
    const root = document.createElement('div');
    const cues: TimingCueOverlay[] = [1, 2, 3, 4].map((n) => ({
      key: `cue-${n}`,
      screenX: n * 50,
      screenY: 120,
      remainingTicks: n - 1,
      leadTicks: 4,
      style: 'tick-counter',
      tone: 'move',
      order: Math.min(3, n) as 1 | 2 | 3,
      label: `Step ${n}`,
    }));

    renderTimingCuesDom(root, cues);
    const container = root.querySelector('[data-tutorial-timing-cues]');
    expect(container?.children.length).toBe(3);
    expect(container?.children[0]?.getAttribute('data-cue-style')).toBe('tick-counter');

    // Switch live to Osu approach circles.
    renderTimingCuesDom(
      root,
      cues.map((c) => ({ ...c, style: 'approach-circle' as const })),
    );
    expect(container?.children.length).toBe(3);
    expect(container?.children[0]?.getAttribute('data-cue-style')).toBe('approach-circle');
    expect(container?.children[0]?.querySelector('[data-outer-ring]')).not.toBeNull();

    // Clearing removes the container cleanly.
    renderTimingCuesDom(root, []);
    expect(root.querySelector('[data-tutorial-timing-cues]')).toBeNull();
  });
});
