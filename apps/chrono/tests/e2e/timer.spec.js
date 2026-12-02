import { expect, test } from '@playwright/test';
import { createProject, FROZEN_NOW, openApp } from './support.js';

test('timer: start from the quick add, pause, resume, stop', async ({ page }) => {
  const { errors } = await openApp(page, { clock: true });
  await createProject(page, 'Alpha');
  // The timers are in the page header of the Timeline (decision F), no longer in the sidebar.
  const timers = page.getByRole('main').getByRole('region', { name: 'Chronos' });

  // Start
  await timers.getByRole('button', { name: 'Démarrer un chrono' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajouter un chrono' });
  await dialog.getByRole('textbox', { name: 'Sur quoi as-tu travaillé ?' }).fill('Rédaction');
  await dialog.getByRole('button', { name: 'Démarrer', exact: true }).click();
  await expect(timers.getByText('Rédaction')).toBeVisible();
  await expect(timers.getByRole('button', { name: 'Mettre en pause' })).toBeVisible();

  // Pause then resume
  await page.clock.runFor('02:00');
  await timers.getByRole('button', { name: 'Mettre en pause' }).click();
  await expect(timers.getByRole('button', { name: 'Reprendre' })).toBeVisible();
  await timers.getByRole('button', { name: 'Reprendre' }).click();
  await expect(timers.getByRole('button', { name: 'Mettre en pause' })).toBeVisible();

  // Stop: the session appears in the list of the day with its duration
  await page.clock.runFor('03:00');
  await timers.getByRole('button', { name: 'Arrêter & enregistrer' }).click();
  await expect(timers.getByText('Aucun chrono actif')).toBeVisible();
  const row = page.getByRole('main').getByText('Rédaction');
  await expect(row.first()).toBeVisible();
  await expect(page.getByRole('main').getByText('00:05').first()).toBeVisible();

  expect(errors).toEqual([]);
});

/**
 * Makes the page believe its tab is hidden or visible again (the browser under test always
 * shows it), and fires the event the app listens to.
 * @param {import('@playwright/test').Page} page
 * @param {'hidden' | 'visible'} state
 */
async function setTabVisibility(page, state) {
  await page.evaluate((next) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => next });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => next === 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}

/**
 * Starts a timer with the clock stopped at 10:00:30: the installed clock otherwise keeps flowing
 * in real time, and the figures of the tests would drift. From here on, time only moves with
 * `page.clock.runFor`.
 * @param {import('@playwright/test').Page} page
 */
async function startFrozenTimer(page) {
  const { errors } = await openApp(page, { clock: true });
  await createProject(page, 'Alpha');
  await page.clock.pauseAt(new Date(FROZEN_NOW.getTime() + 30_000));
  const timers = page.getByRole('main').getByRole('region', { name: 'Chronos' });
  await timers.getByRole('button', { name: 'Démarrer un chrono' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajouter un chrono' });
  await dialog.getByRole('textbox', { name: 'Sur quoi as-tu travaillé ?' }).fill('Rédaction');
  await dialog.getByRole('button', { name: 'Démarrer', exact: true }).click();
  return { errors, elapsed: timers.locator('.ch-kpi--md') };
}

test('a hidden tab runs no clock and draws nothing, and catches up when it is visible again', async ({
  page,
}) => {
  const { errors, elapsed } = await startFrozenTimer(page);
  await page.clock.runFor('00:03');
  await expect(elapsed).toHaveText('00:00:03');
  await page.evaluate(() => {
    document.querySelector('[data-role="timeline-scroll"]')?.setAttribute('data-mark', 'kept');
  });

  await setTabVisibility(page, 'hidden');
  await page.clock.runFor('10:00');

  // Nothing ran in the hidden tab: the chart is the same node and the timer shows the old figure.
  await expect(page.locator('[data-role="timeline-scroll"][data-mark="kept"]')).toHaveCount(1);
  await expect(elapsed).toHaveText('00:00:03');

  await setTabVisibility(page, 'visible');

  await expect(elapsed).toHaveText('00:10:03');
  expect(errors).toEqual([]);
});

test('the Timeline is drawn again once a minute while the timer cards count seconds', async ({
  page,
}) => {
  const { errors, elapsed } = await startFrozenTimer(page);
  const timeWorked = page
    .getByText('Temps travaillé', { exact: true })
    .locator('xpath=following-sibling::div[1]');
  const markedChart = page.locator('[data-role="timeline-scroll"][data-mark="kept"]');
  await page.clock.runFor('00:03');
  await expect(elapsed).toHaveText('00:00:03');
  await expect(timeWorked).toHaveText('00:00');
  await page.evaluate(() => {
    document.querySelector('[data-role="timeline-scroll"]')?.setAttribute('data-mark', 'kept');
  });

  // The cards move every second, the chart stays: it shows minutes (10:00:53).
  await page.clock.runFor('00:20');
  await expect(elapsed).toHaveText('00:00:23');
  await expect(markedChart).toHaveCount(1);

  // The minute changed at 10:01:00 (now 10:01:53): the chart was drawn again.
  await page.clock.runFor('01:00');
  await expect(elapsed).toHaveText('00:01:23');
  await expect(markedChart).toHaveCount(0);

  // At 10:02:00 the timer had run 1 min 30 s: the time worked shows 00:01 (now 10:02:53).
  await page.clock.runFor('01:00');
  await expect(elapsed).toHaveText('00:02:23');
  await expect(timeWorked).toHaveText('00:01');
  expect(errors).toEqual([]);
});
