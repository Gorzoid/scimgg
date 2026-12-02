import type { Coordinate } from '../../types/simulation';
import type { TileMarker } from '../../types/tileMarkers';
import { OVERLAY_LAYER_Z_INDEX, type TimingCueOverlay } from '../core/commands';

export type TutorialTimingStyle = 'tick-counter' | 'approach-circle';
export type TutorialTimingCueTone = 'move' | 'attack' | 'special';

export type TutorialTimingCueTarget =
  | { readonly kind: 'tile'; readonly tile: Coordinate }
  | { readonly kind: 'npc'; readonly actorId: string };

/**
 * Semantic timing cue emitted by a tutorial step (e.g. "click Mage Hand on tick 5",
 * "click Mage Mid on tick 6"). The renderer projects each target onto the live 2D/3D
 * viewport and caps visible cues to {@link MAX_VISIBLE_TIMING_CUES} at a time.
 */
export interface TutorialTimingCue {
  readonly id: string;
  readonly target: TutorialTimingCueTarget;
  /** Exact engine tick on which the click should land. */
  readonly dueTick: number;
  /** Lead-in window in ticks before `dueTick` (defaults to 4). */
  readonly leadTicks?: number;
  /** Optional short caption shown beside/below the cue (e.g. 'Pinky', 'Mage Hand'). */
  readonly label?: string;
  readonly tone: TutorialTimingCueTone;
}

export interface SelectedTimingCue {
  readonly id: string;
  readonly target: TutorialTimingCueTarget;
  readonly dueTick: number;
  readonly leadTicks: number;
  readonly remainingTicks: number;
  readonly label?: string;
  readonly tone: TutorialTimingCueTone;
  readonly order: 1 | 2 | 3;
}

/** Strict cap on simultaneously highlighted tiles/entities to prevent visual clutter. */
export const MAX_VISIBLE_TIMING_CUES = 3;
export const DEFAULT_TIMING_CUE_LEAD_TICKS = 4;
const POST_DUE_GRACE_TICKS = 0.85;
const CLICK_NOW_WINDOW_TICKS = 0.25;

function targetKey(target: TutorialTimingCueTarget): string {
  return target.kind === 'tile' ? `tile:${target.tile[0]},${target.tile[1]}` : `npc:${target.actorId}`;
}

/**
 * Selects up to {@link maxCount} active upcoming timing cues for `interpolatedTick`:
 * - Filters to cues within `[-0.45, leadTicks]` of `dueTick`
 * - Sorts soonest `dueTick` first
 * - Deduplicates by target (keeping the earliest upcoming click per tile or NPC)
 * - Enforces a hard cap of at most 3 simultaneous targets.
 */
export function selectVisibleTimingCues(
  cues: readonly TutorialTimingCue[],
  interpolatedTick: number,
  maxCount: number = MAX_VISIBLE_TIMING_CUES,
): SelectedTimingCue[] {
  if (cues.length === 0 || maxCount <= 0) return [];
  const cap = Math.min(maxCount, MAX_VISIBLE_TIMING_CUES);

  const candidates = cues
    .map((cue) => {
      const leadTicks = Math.max(1, cue.leadTicks ?? DEFAULT_TIMING_CUE_LEAD_TICKS);
      const remainingTicks = cue.dueTick - interpolatedTick;
      return { cue, leadTicks, remainingTicks };
    })
    .filter(({ leadTicks, remainingTicks }) => remainingTicks <= leadTicks && remainingTicks >= -POST_DUE_GRACE_TICKS)
    .sort((a, b) => a.cue.dueTick - b.cue.dueTick || a.cue.id.localeCompare(b.cue.id));

  const seenTargets = new Set<string>();
  const selected: SelectedTimingCue[] = [];

  for (const item of candidates) {
    const key = targetKey(item.cue.target);
    if (seenTargets.has(key)) continue;
    seenTargets.add(key);
    const order = (selected.length + 1) as 1 | 2 | 3;
    selected.push({
      id: item.cue.id,
      target: item.cue.target,
      dueTick: item.cue.dueTick,
      leadTicks: item.leadTicks,
      remainingTicks: item.remainingTicks,
      ...(item.cue.label ? { label: item.cue.label } : {}),
      tone: item.cue.tone,
      order,
    });
    if (selected.length >= cap) break;
  }

  return selected;
}

const TONE_ACCENT_HEX: Record<TutorialTimingCueTone, string> = {
  move: '#38BDF8',
  attack: '#FACC15',
  special: '#FB923C',
};

const CLICK_NOW_HEX = '#4ADE80';

/**
 * Builds at most 3 synthetic tile markers matching the currently active tile timing cues.
 * Respects the global 3-target cap across both tiles and NPCs.
 */
export function buildTimingCueTileHighlights(cues: readonly TutorialTimingCue[], currentTick: number): TileMarker[] {
  const visible = selectVisibleTimingCues(cues, currentTick, MAX_VISIBLE_TIMING_CUES);
  const out: TileMarker[] = [];
  for (const cue of visible) {
    if (cue.target.kind !== 'tile') continue;
    const isNow = cue.remainingTicks <= CLICK_NOW_WINDOW_TICKS;
    const color = isNow ? CLICK_NOW_HEX : TONE_ACCENT_HEX[cue.tone];
    const opacity = cue.order === 1 ? 0.95 : cue.order === 2 ? 0.65 : 0.38;
    const fillOpacity = cue.order === 1 ? (isNow ? 0.24 : 0.14) : cue.order === 2 ? 0.08 : 0.04;
    out.push({
      x: cue.target.tile[0],
      y: cue.target.tile[1],
      color,
      opacity,
      fillOpacity,
    });
  }
  return out;
}

/**
 * Computes pure layout metrics for a single timing cue overlay so rendering stays deterministic
 * and unit-testable for both `'tick-counter'` and `'approach-circle'` display styles.
 */
export interface ApproachCircleGeometry {
  readonly innerRadiusPx: number;
  readonly outerRadiusPx: number;
  readonly progress: number;
  readonly isNow: boolean;
  readonly accentColor: string;
  readonly ringOpacity: number;
  readonly containerOpacity: number;
}

export function computeApproachCircleGeometry(cue: TimingCueOverlay): ApproachCircleGeometry {
  const isNow = cue.remainingTicks <= CLICK_NOW_WINDOW_TICKS;
  const clampedRemaining = Math.max(0, cue.remainingTicks);
  const progress = Math.max(0, Math.min(1, clampedRemaining / Math.max(1, cue.leadTicks)));
  const innerRadiusPx = cue.order === 1 ? 18 : cue.order === 2 ? 15 : 12;
  const outerRadiusPx = innerRadiusPx * (1 + 2.35 * progress);
  const accentColor = isNow ? CLICK_NOW_HEX : TONE_ACCENT_HEX[cue.tone];
  const baseOpacity = cue.order === 1 ? 1 : cue.order === 2 ? 0.78 : 0.48;
  const ringOpacity = Math.max(0.22, Math.min(1, 0.28 + (1 - progress) * 0.72));
  return {
    innerRadiusPx,
    outerRadiusPx,
    progress,
    isNow,
    accentColor,
    ringOpacity,
    containerOpacity: baseOpacity,
  };
}

export interface TickCounterCuePresentation {
  readonly text: string;
  readonly accentColor: string;
  readonly isNow: boolean;
  readonly badgeSizePx: number;
  readonly fontSizePx: number;
  readonly opacity: number;
}

export function computeTickCounterPresentation(cue: TimingCueOverlay): TickCounterCuePresentation {
  const isNow = cue.remainingTicks <= CLICK_NOW_WINDOW_TICKS;
  const ticksLeft = isNow ? 0 : Math.ceil(cue.remainingTicks);
  const text = isNow ? '0' : String(ticksLeft);
  const accentColor = isNow ? CLICK_NOW_HEX : ticksLeft <= 1 ? '#FACC15' : TONE_ACCENT_HEX[cue.tone];
  const badgeSizePx = cue.order === 1 ? 30 : cue.order === 2 ? 25 : 21;
  const fontSizePx = cue.order === 1 ? 17 : cue.order === 2 ? 14 : 12;
  const opacity = cue.order === 1 ? 1 : cue.order === 2 ? 0.78 : 0.48;
  return { text, accentColor, isNow, badgeSizePx, fontSizePx, opacity };
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const APPROACH_SVG_SIZE = 136;
const APPROACH_SVG_CENTER = APPROACH_SVG_SIZE / 2;

function createTickCounterNode(): HTMLDivElement {
  const wrapper = document.createElement('div');
  wrapper.setAttribute('data-cue-style', 'tick-counter');
  wrapper.style.position = 'absolute';
  wrapper.style.pointerEvents = 'none';
  wrapper.style.transform = 'translate(-50%, -50%)';
  wrapper.style.display = 'flex';
  wrapper.style.flexDirection = 'column';
  wrapper.style.alignItems = 'center';
  wrapper.style.gap = '2px';

  const badge = document.createElement('div');
  badge.setAttribute('data-cue-badge', 'true');
  badge.style.display = 'flex';
  badge.style.alignItems = 'center';
  badge.style.justifyContent = 'center';
  badge.style.borderRadius = '999px';
  badge.style.background = 'rgba(10, 14, 22, 0.86)';
  badge.style.fontFamily = "'RuneScape Bold 12', monospace";
  badge.style.lineHeight = '1';
  badge.style.textShadow = '1px 1px 0 #000';
  badge.style.boxSizing = 'border-box';
  wrapper.appendChild(badge);

  const label = document.createElement('span');
  label.setAttribute('data-cue-label', 'true');
  label.style.fontFamily = "'RuneScape Small', monospace";
  label.style.fontSize = '12px';
  label.style.lineHeight = '1';
  label.style.padding = '1px 5px';
  label.style.borderRadius = '4px';
  label.style.background = 'rgba(10, 14, 22, 0.78)';
  label.style.textShadow = '1px 1px 0 #000';
  label.style.whiteSpace = 'nowrap';
  wrapper.appendChild(label);

  return wrapper;
}

function createApproachCircleNode(): HTMLDivElement {
  const wrapper = document.createElement('div');
  wrapper.setAttribute('data-cue-style', 'approach-circle');
  wrapper.style.position = 'absolute';
  wrapper.style.pointerEvents = 'none';
  wrapper.style.transform = 'translate(-50%, -50%)';
  wrapper.style.width = `${APPROACH_SVG_SIZE}px`;
  wrapper.style.height = `${APPROACH_SVG_SIZE}px`;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(APPROACH_SVG_SIZE));
  svg.setAttribute('height', String(APPROACH_SVG_SIZE));
  svg.setAttribute('viewBox', `0 0 ${APPROACH_SVG_SIZE} ${APPROACH_SVG_SIZE}`);
  svg.style.display = 'block';
  svg.style.overflow = 'visible';

  const outerShadow = document.createElementNS(SVG_NS, 'circle');
  outerShadow.setAttribute('data-outer-shadow', 'true');
  outerShadow.setAttribute('cx', String(APPROACH_SVG_CENTER));
  outerShadow.setAttribute('cy', String(APPROACH_SVG_CENTER));
  outerShadow.setAttribute('fill', 'none');
  outerShadow.setAttribute('stroke', 'rgba(0, 0, 0, 0.7)');
  svg.appendChild(outerShadow);

  const outerRing = document.createElementNS(SVG_NS, 'circle');
  outerRing.setAttribute('data-outer-ring', 'true');
  outerRing.setAttribute('cx', String(APPROACH_SVG_CENTER));
  outerRing.setAttribute('cy', String(APPROACH_SVG_CENTER));
  outerRing.setAttribute('fill', 'none');
  svg.appendChild(outerRing);

  const innerCircle = document.createElementNS(SVG_NS, 'circle');
  innerCircle.setAttribute('data-inner-circle', 'true');
  innerCircle.setAttribute('cx', String(APPROACH_SVG_CENTER));
  innerCircle.setAttribute('cy', String(APPROACH_SVG_CENTER));
  svg.appendChild(innerCircle);

  const orderText = document.createElementNS(SVG_NS, 'text');
  orderText.setAttribute('data-order-text', 'true');
  orderText.setAttribute('x', String(APPROACH_SVG_CENTER));
  orderText.setAttribute('y', String(APPROACH_SVG_CENTER));
  orderText.setAttribute('text-anchor', 'middle');
  orderText.setAttribute('dominant-baseline', 'central');
  orderText.setAttribute('font-family', "'RuneScape Bold 12', monospace");
  orderText.setAttribute('paint-order', 'stroke');
  orderText.setAttribute('stroke', '#000');
  orderText.setAttribute('stroke-width', '2.5');
  svg.appendChild(orderText);

  wrapper.appendChild(svg);

  const label = document.createElement('span');
  label.setAttribute('data-cue-label', 'true');
  label.style.position = 'absolute';
  label.style.left = '50%';
  label.style.transform = 'translateX(-50%)';
  label.style.fontFamily = "'RuneScape Small', monospace";
  label.style.fontSize = '12px';
  label.style.lineHeight = '1';
  label.style.padding = '1px 5px';
  label.style.borderRadius = '4px';
  label.style.background = 'rgba(10, 14, 22, 0.8)';
  label.style.textShadow = '1px 1px 0 #000';
  label.style.whiteSpace = 'nowrap';
  wrapper.appendChild(label);

  return wrapper;
}

/**
 * Imperatively updates the `[data-tutorial-timing-cues]` DOM overlay layer inside a viewport's
 * overhead container (shared by both 3D WebGL and 2D viewports at 60fps with zero React re-renders).
 */
export function renderTimingCuesDom(root: HTMLDivElement | null, cues: readonly TimingCueOverlay[]): void {
  if (!root) return;

  let container = root.querySelector('[data-tutorial-timing-cues]') as HTMLDivElement | null;
  if (cues.length === 0) {
    if (container) container.remove();
    return;
  }

  if (!container) {
    container = document.createElement('div');
    container.setAttribute('data-tutorial-timing-cues', 'true');
    container.style.position = 'absolute';
    container.style.top = '0';
    container.style.left = '0';
    container.style.pointerEvents = 'none';
    container.style.zIndex = `${OVERLAY_LAYER_Z_INDEX.timingCues}`;
    root.appendChild(container);
  }

  const capped = cues.slice(0, MAX_VISIBLE_TIMING_CUES);
  while (container.children.length > capped.length) {
    const last = container.lastChild;
    if (!last) break;
    container.removeChild(last);
  }

  for (let i = 0; i < capped.length; i++) {
    const cue = capped[i];
    let node = container.children[i] as HTMLDivElement | undefined;
    if (!node || node.getAttribute('data-cue-style') !== cue.style) {
      const replacement = cue.style === 'approach-circle' ? createApproachCircleNode() : createTickCounterNode();
      if (node) {
        container.replaceChild(replacement, node);
      } else {
        container.appendChild(replacement);
      }
      node = replacement;
    }

    node.setAttribute('data-cue-key', cue.key);
    node.setAttribute('data-cue-order', String(cue.order));
    node.style.left = `${cue.screenX}px`;
    node.style.top = `${cue.screenY}px`;
    // Higher priority cue (order 1) always paints above secondary cues.
    node.style.zIndex = String(10 - cue.order);

    const labelEl = node.querySelector('[data-cue-label]') as HTMLSpanElement | null;
    const showLabel = Boolean(cue.label) && cue.order <= 2;

    if (cue.style === 'tick-counter') {
      const pres = computeTickCounterPresentation(cue);
      node.style.opacity = String(pres.opacity);

      const badge = node.querySelector('[data-cue-badge]') as HTMLDivElement | null;
      if (badge) {
        badge.style.width = `${pres.badgeSizePx}px`;
        badge.style.height = `${pres.badgeSizePx}px`;
        badge.style.fontSize = `${pres.fontSizePx}px`;
        badge.style.color = pres.accentColor;
        badge.style.border = `${cue.order === 1 ? 2.5 : 2}px solid ${pres.accentColor}`;
        badge.style.boxShadow = pres.isNow
          ? `0 0 12px ${pres.accentColor}, inset 0 0 6px rgba(74, 222, 128, 0.35)`
          : '0 2px 6px rgba(0, 0, 0, 0.65)';
        badge.style.transform = pres.isNow ? 'scale(1.16)' : 'scale(1)';
        if (badge.textContent !== pres.text) badge.textContent = pres.text;
      }

      if (labelEl) {
        labelEl.style.display = showLabel ? 'block' : 'none';
        if (showLabel && cue.label) {
          labelEl.style.color = pres.accentColor;
          if (labelEl.textContent !== cue.label) labelEl.textContent = cue.label;
        }
      }
    } else {
      const geom = computeApproachCircleGeometry(cue);
      node.style.opacity = String(geom.containerOpacity);

      const outerShadow = node.querySelector('[data-outer-shadow]') as SVGCircleElement | null;
      const outerRing = node.querySelector('[data-outer-ring]') as SVGCircleElement | null;
      const innerCircle = node.querySelector('[data-inner-circle]') as SVGCircleElement | null;
      const orderText = node.querySelector('[data-order-text]') as SVGTextElement | null;

      const outerStrokeWidth = cue.order === 1 ? 3.2 : 2.2;
      if (outerShadow) {
        outerShadow.setAttribute('r', geom.outerRadiusPx.toFixed(1));
        outerShadow.setAttribute('stroke-width', String(outerStrokeWidth + 2));
        outerShadow.setAttribute('stroke-opacity', (geom.ringOpacity * 0.7).toFixed(2));
      }
      if (outerRing) {
        outerRing.setAttribute('r', geom.outerRadiusPx.toFixed(1));
        outerRing.setAttribute('stroke', geom.accentColor);
        outerRing.setAttribute('stroke-width', String(outerStrokeWidth));
        outerRing.setAttribute('stroke-opacity', geom.ringOpacity.toFixed(2));
      }
      if (innerCircle) {
        const displayInnerR = geom.isNow ? geom.innerRadiusPx * 1.12 : geom.innerRadiusPx;
        innerCircle.setAttribute('r', displayInnerR.toFixed(1));
        innerCircle.setAttribute('fill', geom.isNow ? 'rgba(74, 222, 128, 0.28)' : 'rgba(10, 14, 22, 0.62)');
        innerCircle.setAttribute('stroke', geom.accentColor);
        innerCircle.setAttribute('stroke-width', cue.order === 1 ? '2.8' : '2');
      }
      if (orderText) {
        orderText.setAttribute('fill', geom.isNow ? '#FFFFFF' : geom.accentColor);
        orderText.setAttribute('font-size', cue.order === 1 ? '16' : cue.order === 2 ? '13' : '11');
        const labelText = String(cue.order);
        if (orderText.textContent !== labelText) orderText.textContent = labelText;
      }

      if (labelEl) {
        labelEl.style.display = showLabel ? 'block' : 'none';
        if (showLabel && cue.label) {
          labelEl.style.top = `${APPROACH_SVG_CENTER + geom.innerRadiusPx + 5}px`;
          labelEl.style.color = geom.accentColor;
          if (labelEl.textContent !== cue.label) labelEl.textContent = cue.label;
        }
      }
    }
  }
}
