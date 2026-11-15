// @vitest-environment jsdom
// Phones and touch: the Files menu in the header, pinching the map, and dragging a deployment zone's edge.
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { App } from './App';
import { createStore, type Store } from './store';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

// the map drawn 1000 x 600 px: on the default 2,000 x 1,200 yd field, 2 yd a pixel
const rect = { left: 0, top: 0, width: 1000, height: 600, right: 1000, bottom: 600, x: 0, y: 0, toJSON: () => ({}) };
const svg = () => screen.getByRole('img', { name: /^Battlefield/ }) as unknown as SVGSVGElement;
function shown(s: Store) {
  render(<App store={s} />);
  svg().getBoundingClientRect = () => rect as DOMRect;
}

describe('the header on a phone', () => {
  it('the main action stays out; the rest fold behind Files, which opens and closes', () => {
    render(<App store={createStore(1863)} />);
    const toggle = screen.getByRole('button', { name: 'Files' });
    const more = document.getElementById('file-more')!;
    expect(more.contains(screen.getByRole('button', { name: 'Download battle' }))).toBe(true);
    expect(more.contains(screen.getByLabelText("Load players' orders"))).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(more.classList.contains('open')).toBe(true);
    fireEvent.click(toggle);
    expect(more.classList.contains('open')).toBe(false);
  });

  it('a player\'s main action is their orders', () => {
    const s = createStore(1863, 'player');
    s.start();
    render(<App store={s} />);
    const more = document.getElementById('file-more')!;
    expect(more.contains(screen.getByRole('button', { name: 'Download my orders' }))).toBe(false);
  });
});

describe('pinching the map', () => {
  const touch = (type: 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel', target: Element, id: number,
    x = 0, y = 0) => fireEvent[type](target, { pointerId: id, clientX: x, clientY: y });

  it('two fingers zoom about their middle; fingers together do nothing; one left over neither pans nor zooms', () => {
    const s = createStore(1863);
    shown(s);
    const ground = document.querySelector('rect.field')!;
    touch('pointerDown', ground, 1, 400, 300);
    touch('pointerDown', ground, 2, 600, 300);
    touch('pointerMove', ground, 2, 800, 300); // twice as far apart: twice as close, about (600, 300) px
    expect(s.view.value).toEqual({ x: 600, y: 300, w: 1000, h: 600 });
    touch('pointerDown', ground, 4, 0, 0); // a third finger, lifted: still pinching with the two
    touch('pointerUp', ground, 4);
    touch('pointerMove', ground, 1, 800, 300); // together: no zoom
    touch('pointerMove', ground, 1, 700, 300); // from together: still none
    expect(s.view.value.w).toBe(1000);
    touch('pointerMove', ground, 1, 600, 300); // 200 px apart from 100: closer again
    expect(s.view.value.w).toBe(500);
    touch('pointerUp', ground, 2, 800, 300);
    const view = s.view.value;
    touch('pointerMove', ground, 1, 100, 100); // the finger left over: nothing
    expect(s.view.value).toEqual(view);
    touch('pointerCancel', ground, 1);
    touch('pointerMove', ground, 9, 0, 0); // a pointer never down (a mouse passing): nothing
    expect(s.view.value).toEqual(view);
    // all lifted: one finger pans again
    touch('pointerDown', ground, 3, 500, 300);
    touch('pointerMove', ground, 3, 400, 300);
    expect(s.view.value.x).toBeGreaterThan(view.x);
  });

  it('a second finger stops a unit being dragged', () => {
    const s = createStore(1863);
    shown(s);
    const block = screen.getByRole('button', { name: /^1st Minnesota,/ });
    const before = s.mapUnits.value.find((u) => u.uid === 'us_1mn')!;
    touch('pointerDown', block, 1, 100, 100);
    touch('pointerDown', document.querySelector('rect.field')!, 2, 300, 100);
    touch('pointerMove', block, 1, 150, 150);
    const after = s.mapUnits.value.find((u) => u.uid === 'us_1mn')!;
    expect([after.x, after.y]).toEqual([before.x, before.y]);
  });
});

describe('a deployment zone\'s edges and label', () => {
  const edge = (side: string, which: string) => screen.getByRole('slider', { name: new RegExp(`^${side} zone ${which} edge`) });
  const handle = (side: string) => screen.getByRole('button', { name: `Move the ${side} deployment zone` });

  it('an edge dragged to resize the zone, the far edge staying put, kept on the field and 50 yd each way', () => {
    const s = createStore(1863);
    shown(s);
    const top = edge('Union', 'top');
    expect(top.getAttribute('aria-valuenow')).toBe('840');
    fireEvent.pointerDown(top, { pointerId: 1, clientX: 500, clientY: 420 });
    fireEvent.pointerMove(top, { pointerId: 1, clientX: 500, clientY: 400 }); // y 800
    expect(s.zoneRects.value[0]).toEqual({ x: 0, y: 800, w: 2000, h: 400 });
    fireEvent.pointerMove(top, { pointerId: 1, clientX: 500, clientY: 590 }); // y 1180: kept 50 yd deep
    expect(s.zoneRects.value[0]).toMatchObject({ y: 1150, h: 50 });
    fireEvent.pointerUp(top, { pointerId: 1 });
    fireEvent.pointerMove(top, { pointerId: 1, clientX: 500, clientY: 300 });
    expect(s.zoneRects.value[0].y).toBe(1150);
    const right = edge('Confederate', 'right');
    fireEvent.pointerDown(right, { pointerId: 2, clientX: 1000, clientY: 100 });
    fireEvent.pointerMove(right, { pointerId: 2, clientX: 600, clientY: 100 }); // x 1200
    expect(s.zoneRects.value[1]).toEqual({ x: 0, y: 0, w: 1200, h: 360 });
    expect(right.getAttribute('aria-orientation')).toBe('horizontal');
  });

  it('or moved with the arrow keys along its own way (Shift for bigger steps); other keys do nothing', () => {
    const s = createStore(1863);
    shown(s);
    fireEvent.keyDown(edge('Union', 'top'), { key: 'ArrowUp' });
    expect(s.zoneRects.value[0]).toMatchObject({ y: 830, h: 370 });
    fireEvent.keyDown(edge('Union', 'top'), { key: 'ArrowDown', shiftKey: true });
    expect(s.zoneRects.value[0]).toMatchObject({ y: 880, h: 320 });
    fireEvent.keyDown(edge('Confederate', 'bottom'), { key: 'ArrowDown' });
    expect(s.zoneRects.value[1].h).toBe(370);
    fireEvent.keyDown(edge('Confederate', 'left'), { key: 'ArrowRight', shiftKey: true });
    expect(s.zoneRects.value[1]).toMatchObject({ x: 50, w: 1950 });
    fireEvent.keyDown(edge('Confederate', 'left'), { key: 'ArrowUp' });
    fireEvent.keyDown(edge('Union', 'top'), { key: 'ArrowLeft' });
    expect(s.zoneRects.value).toEqual([{ x: 0, y: 880, w: 2000, h: 320 }, { x: 50, y: 0, w: 1950, h: 370 }]);
  });

  it('the label moves the whole zone, dragged or with the arrow keys, as far as the field allows', () => {
    const s = createStore(1863);
    s.setZone(0, { x: 200, y: 700, w: 600, h: 300 });
    shown(s);
    const union = handle('Union');
    fireEvent.pointerDown(union, { pointerId: 1, clientX: 100, clientY: 400 });
    fireEvent.pointerMove(union, { pointerId: 1, clientX: 150, clientY: 350 }); // 100 yd east, 100 north
    expect(s.zoneRects.value[0]).toEqual({ x: 300, y: 600, w: 600, h: 300 });
    fireEvent.pointerMove(union, { pointerId: 1, clientX: 150, clientY: 900 }); // past the bottom: stops there
    expect(s.zoneRects.value[0]).toMatchObject({ y: 900 });
    fireEvent.pointerUp(union, { pointerId: 1 });
    fireEvent.pointerMove(union, { pointerId: 1, clientX: 0, clientY: 0 });
    expect(s.zoneRects.value[0]).toMatchObject({ x: 300, y: 900 });
    fireEvent.keyDown(handle('Union'), { key: 'ArrowLeft' });
    fireEvent.keyDown(handle('Union'), { key: 'ArrowUp', shiftKey: true });
    fireEvent.keyDown(handle('Union'), { key: 'Enter' });
    expect(s.zoneRects.value[0]).toEqual({ x: 290, y: 850, w: 600, h: 300 });
  });

  it('only in setup, and only for the admin', () => {
    const player = createStore(1863, 'player');
    shown(player);
    expect(screen.queryAllByRole('slider')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /deployment zone/ })).toBeNull();
    cleanup();
    const s = createStore(1863);
    s.approve(0);
    s.approve(1);
    s.openDeployment();
    shown(s);
    expect(screen.queryAllByRole('slider')).toHaveLength(0);
  });
});
