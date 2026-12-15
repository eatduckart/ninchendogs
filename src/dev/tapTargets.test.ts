// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { hitElement, isSmallTarget, liftClear, MIN_TAP_PX, scanTapTargets } from './tapTargets';

/** happy-dom has no layout, so each element gets the box a browser would measure. */
function place(el: Element, x: number, y: number, width: number, height: number): void {
  el.getBoundingClientRect = () => DOMRect.fromRect({ x, y, width, height });
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('tap targets', () => {
  it('flags a target when either side is under 44 px, allowing sub-pixel layout', () => {
    expect(MIN_TAP_PX).toBe(44);
    expect(isSmallTarget(44, 44)).toBe(false);
    expect(isSmallTarget(43.8, 120)).toBe(false);
    expect(isSmallTarget(120, 40)).toBe(true);
    expect(isSmallTarget(30, 60)).toBe(true);
  });

  it('measures a checkbox or radio through the label around it', () => {
    document.body.innerHTML = '<label id="outer"><input id="box" type="checkbox"> Safe-area edges</label><input id="bare" type="radio">';
    expect(hitElement(document.getElementById('box')!)).toBe(document.getElementById('outer'));
    expect(hitElement(document.getElementById('bare')!)).toBe(document.getElementById('bare'));
  });

  it('finds visible on-screen controls and skips the dev tools and hidden ones', () => {
    document.body.innerHTML = [
      '<button id="big">Feed</button>',
      '<a id="small" href="#settings">Settings</a>',
      '<button id="away">Off screen</button>',
      '<button id="hidden" style="visibility: hidden">Hidden</button>',
      '<div id="dev-tools"><button id="dev">Dev</button></div>',
    ].join('');
    place(document.getElementById('big')!, 10, 600, 120, 48);
    place(document.getElementById('small')!, 300, 20, 60, 24);
    place(document.getElementById('away')!, 500, 20, 60, 60);
    place(document.getElementById('hidden')!, 10, 10, 60, 60);
    place(document.getElementById('dev')!, 8, 760, 44, 44);

    const devRoot = document.getElementById('dev-tools')!;
    const boxes = scanTapTargets(document, { width: 400, height: 800 }, (el) => devRoot.contains(el));
    expect(boxes).toEqual([
      { x: 10, y: 600, width: 120, height: 48, small: false },
      { x: 300, y: 20, width: 60, height: 24, small: true },
    ]);
  });
});

describe('keeping the Dev button clear of game controls', () => {
  // A 44 px button in the bottom-left corner of an 800 px tall screen.
  const button = { x: 8, y: 748, width: 44, height: 44 };

  it('stays put when nothing is under it', () => {
    expect(liftClear(button, [{ x: 100, y: 700, width: 80, height: 80 }], 8, 400)).toBe(0);
  });

  it('rises just above a care button it would cover, with a gap', () => {
    const care = { x: 16, y: 712, width: 80, height: 76 };
    const lift = liftClear(button, [care], 8, 400);
    expect(button.y + button.height - lift).toBe(care.y - 8);
  });

  it('keeps rising past a control stacked above the first one', () => {
    const care = { x: 16, y: 712, width: 80, height: 76 };
    const picker = { x: 0, y: 640, width: 375, height: 60 };
    const lift = liftClear(button, [care, picker], 8, 400);
    expect(button.y + button.height - lift).toBe(picker.y - 8);
  });

  it('never rises further than allowed', () => {
    const tall = { x: 0, y: 100, width: 375, height: 700 };
    expect(liftClear(button, [tall], 8, 300)).toBe(300);
  });
});
