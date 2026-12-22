// @vitest-environment happy-dom

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_VISUAL_TICKS_OPTIONS, type VisualTicksOptions } from '../../types/visualTicks';
import { TooltipProvider } from '../Tooltip';
import { VisualTicksOverlay } from '../VisualTicksOverlay';

const OPTIONS: VisualTicksOptions = { ...DEFAULT_VISUAL_TICKS_OPTIONS, tickCount: 4 };

function overlay(currentTick: number, options = OPTIONS, enabled = true, timelineKey = 'live') {
  return <VisualTicksOverlay enabled={enabled} options={options} currentTick={currentTick} timelineKey={timelineKey} />;
}

const renderAt = (...args: Parameters<typeof overlay>) => render(overlay(...args), { wrapper: TooltipProvider });
const currentNumber = (container: HTMLElement) => container.querySelector('.is-current')?.textContent;

describe('VisualTicksOverlay', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('renders nothing when disabled', () => {
    expect(renderAt(1, OPTIONS, false).container.firstChild).toBeNull();
  });

  it('draws one shape per tick and lights the current one', () => {
    const { container, rerender } = renderAt(1);
    expect(container.querySelectorAll('.visual-ticks__shape--circle')).toHaveLength(4);
    expect(currentNumber(container)).toBe('1');
    rerender(overlay(4));
    expect(currentNumber(container)).toBe('4');
    rerender(overlay(5));
    expect(currentNumber(container)).toBe('1');
    expect(container.querySelectorAll('.is-current')).toHaveLength(1);
  });

  it('leaves out the shapes or the numbers when they are off', () => {
    const { container } = renderAt(1, { ...OPTIONS, shape: 'none' });
    expect(container.querySelector('.visual-ticks__shape')).toBeNull();
    const plain = renderAt(1, { ...OPTIONS, showNumbers: false });
    expect(plain.container.querySelector('.visual-ticks__number')).toBeNull();
  });

  it('restarts the count on its key, until the tick counter rewinds', () => {
    const { container, rerender } = renderAt(7);
    expect(currentNumber(container)).toBe('3');
    fireEvent.keyDown(document.body, { key: 't' });
    expect(currentNumber(container)).toBe('1');
    rerender(overlay(8));
    expect(currentNumber(container)).toBe('2');
    rerender(overlay(2));
    expect(currentNumber(container)).toBe('2');
    rerender(overlay(3));
    expect(currentNumber(container)).toBe('3');
  });

  it('restarts the count when the timeline is replaced by a later tick, without remounting', () => {
    const { container, rerender } = renderAt(10, OPTIONS, true, 'replay');
    fireEvent.keyDown(document.body, { key: 't' });
    expect(currentNumber(container)).toBe('1');
    const panel = container.firstElementChild;
    expect(panel).not.toBeNull();
    rerender(overlay(100, OPTIONS, true, 'live'));
    expect(currentNumber(container)).toBe('4');
    expect(container.firstElementChild).toBe(panel);
  });

  it('paints the current tick over its neighbors, which negative spacing overlaps', () => {
    const css = readFileSync(join(__dirname, '../VisualTicksOverlay.css'), 'utf8');
    expect(css).toMatch(/\.visual-ticks__tick\.is-current\s*\{[^}]*z-index:\s*1;/);
  });

  it('leaves the key alone while typing and while the plugin is off', () => {
    const { container, rerender } = renderAt(7);
    const input = document.body.appendChild(document.createElement('input'));
    fireEvent.keyDown(input, { key: 't' });
    input.remove();
    expect(currentNumber(container)).toBe('3');
    rerender(overlay(7, OPTIONS, false));
    expect(fireEvent.keyDown(document.body, { key: 't' })).toBe(true);
  });
});
