// A tab that is not on screen uses no resources: no one-second clock, no redraw for the
// changes of another tab. It reloads once and starts its clock again when it is visible.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createStore } from '../../src/adapters/store.js';
import {
  installBrowser,
  installDocument,
  trackIntervals,
  uninstallBrowser,
} from './support/browser.js';
import { h } from './support/data.js';

const LOCK = 'chrono-write-lock';

/** @type {ReturnType<typeof installBrowser>} */
let nav;
/** @type {ReturnType<typeof installDocument>} */
let tab;
/** @type {ReturnType<typeof trackIntervals>} */
let intervals;

/** @param {'visible' | 'hidden'} [visibility] */
function setup(visibility = 'visible') {
  nav = installBrowser({ now: h(9) });
  tab = installDocument(visibility);
  intervals = trackIntervals();
}
afterEach(uninstallBrowser);

async function newStore() {
  const store = createStore();
  await store.init();
  return store;
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('the one-second clock', () => {
  beforeEach(() => setup());

  test('runs while the tab is visible', async () => {
    await newStore();

    expect(intervals.size).toBe(1);
  });

  test('does not exist while the tab is hidden', async () => {
    await newStore();

    tab.hide();

    expect(intervals.size).toBe(0);
  });

  test('is back with one tick at once and exactly one interval when the tab is visible again', async () => {
    const store = await newStore();
    const ticks = vi.fn();
    store.onTick(ticks);
    tab.hide();

    tab.show();

    expect(ticks).toHaveBeenCalledTimes(1);
    expect(intervals.size).toBe(1);
    tab.hide();
    tab.show();
    tab.show();
    expect(intervals.size).toBe(1);
  });

  test('flushes the pending writes when the tab gets hidden', async () => {
    const store = await newStore();
    store.actions.addProject('Alpha');

    tab.hide();

    await vi.waitFor(async () => {
      const other = await newStore();
      expect(other.state.projects.map((p) => p.name)).toEqual(['Alpha']);
    });
  });
});

describe('a tab that loads hidden', () => {
  beforeEach(() => setup('hidden'));

  test('does not start the clock, and starts it when it is visible', async () => {
    const store = await newStore();
    const ticks = vi.fn();
    store.onTick(ticks);
    expect(intervals.size).toBe(0);

    tab.show();

    expect(intervals.size).toBe(1);
    expect(ticks).toHaveBeenCalledTimes(1);
  });

  test('never has two intervals when the tab is shown before init ends', async () => {
    const store = createStore();
    const init = store.init();
    tab.show();
    await init;

    expect(intervals.size).toBe(1);
  });
});

describe('a hidden read-only tab', () => {
  beforeEach(() => setup());

  /** The writer, then a read-only reader that is hidden and counts its redraws. */
  async function hiddenReader() {
    const writer = await newStore();
    const reader = await newStore();
    const redraws = vi.fn();
    reader.onState(redraws);
    tab.hide();
    return { writer, reader, redraws };
  }

  test('does not re-read nor redraw for the changes of the writer, and reloads once when visible', async () => {
    const { writer, reader, redraws } = await hiddenReader();

    writer.actions.addProject('Alpha');
    await writer.flush();
    writer.actions.addProject('Beta');
    await writer.flush();
    await settle();

    expect(reader.state.projects).toEqual([]);
    expect(redraws).not.toHaveBeenCalled();

    tab.show();

    await vi.waitFor(() => expect(reader.state.projects).toHaveLength(2));
    await settle();
    expect(redraws).toHaveBeenCalledTimes(1);
  });

  test('reloads nothing when nothing changed while it was hidden', async () => {
    const { reader, redraws } = await hiddenReader();

    tab.show();
    await settle();

    expect(reader.state.readOnly).toBe(true);
    expect(redraws).not.toHaveBeenCalled();
  });

  test('still takes over the write lock while hidden, and does not reload again when visible', async () => {
    const { writer, reader, redraws } = await hiddenReader();
    writer.actions.addProject('Alpha');
    await writer.flush();
    await settle();

    nav.locks.crash(LOCK);

    await vi.waitFor(() => expect(reader.state.readOnly).toBe(false));
    expect(reader.state.projects.map((p) => p.name)).toEqual(['Alpha']);
    const redrawsAfterPromotion = redraws.mock.calls.length;
    tab.show();
    await settle();
    expect(redraws).toHaveBeenCalledTimes(redrawsAfterPromotion);
  });
});
