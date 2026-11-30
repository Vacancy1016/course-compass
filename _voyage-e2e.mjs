import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { chromium } from 'playwright';
import { createCourseCompassServer } from './_serve.mjs';

const temporary = mkdtempSync(join(tmpdir(), 'cc-voyage-'));
const server = createCourseCompassServer({ identityDbPath: join(temporary, 'identity.sqlite') });
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
const errors = [];
const modules = ['dash', 'profile', 'evidence', 'preview', 'paths', 'jobs', 'abroad', 'comps', 'roadmap', 'intel', 'conflict', 'tech'];
try {
  browser = await chromium.launch(process.env.CC_BROWSER_PATH
    ? { executablePath: process.env.CC_BROWSER_PATH }
    : process.platform === 'win32' ? { channel: 'msedge' } : {});
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  await context.route('**/*', route => route.request().url().startsWith(origin + '/')
    ? route.continue() : route.fulfill({ status: 200, body: '' }));
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  for (const module of modules) {
    await page.locator(`#sidebar .nav-item[data-module="${module}"]`).click();
    assert.equal(await page.locator('#view').getAttribute('data-page'), module);
    assert.equal(await page.locator('#sidebar .nav-item[aria-current="page"]').getAttribute('data-module'), module);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Desktop overflow: ${module}`);
    if (module !== 'dash') assert.equal(await page.locator('.voyage-context').count(), 1);
  }
  console.log('All workspaces: desktop navigation, current-page state and layout passed');

  await page.locator('#sidebar .nav-item[data-module="profile"]').click();
  await page.locator('#basic-school').fill('航行回归测试大学');
  await page.locator('#basic-major').fill('计算机科学与技术');
  await page.locator('#basic-grade').selectOption({ label: '大三' });
  for (const [step, module, profilePage] of [[1, 'profile', 1], [2, 'evidence'], [3, 'profile', 3], [4, 'preview']]) {
    await page.locator('.voyage-prep-steps button').nth(step).click();
    assert.equal(await page.evaluate(() => state.module), module);
    if (profilePage != null) assert.equal(await page.evaluate(() => state.profilePage), profilePage);
  }
  assert.equal(await page.evaluate(() => state.confirmed), null);
  assert.equal(await page.evaluate(() => state.profile.school), '航行回归测试大学');
  console.log('Preparation navigation preserves draft and requires explicit confirmation');

  await page.locator('#sidebar .nav-item[data-module="comps"]').click();
  await page.locator('.voyage-practice-directory summary').click();
  const category = await page.locator('[data-action="voyage-comp-category"]').first().getAttribute('data-category');
  await page.locator('[data-action="voyage-comp-category"]').first().click();
  assert.equal(await page.locator('#comps-cat').inputValue(), category);
  await page.locator('[data-action="comps-clear"]').click();
  assert.equal(await page.locator('#comps-cat').inputValue(), 'all');

  await page.locator('#sidebar .nav-item[data-module="intel"]').click();
  await page.locator('.voyage-station-stats [data-action="intel-savedonly"]').click();
  assert.equal(await page.evaluate(() => state.intel.savedOnly), true);
  await page.locator('.voyage-station-stats [data-action="intel-savedonly"]').click();
  assert.equal(await page.evaluate(() => state.intel.savedOnly), false);
  console.log('Practice directory and intelligence station controls passed');

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await mobileContext.route('**/*', route => route.request().url().startsWith(origin + '/')
    ? route.continue() : route.fulfill({ status: 200, body: '' }));
  const mobile = await mobileContext.newPage();
  mobile.on('pageerror', error => errors.push(error.message));
  await mobile.goto(origin, { waitUntil: 'domcontentloaded' });
  for (const module of modules) {
    await mobile.locator('#hamburger').click();
    assert.equal(await mobile.locator('#hamburger').getAttribute('aria-expanded'), 'true');
    await mobile.locator(`#sidebar .nav-item[data-module="${module}"]`).click();
    assert.equal(await mobile.locator('#view').getAttribute('data-page'), module);
    assert.equal(await mobile.locator('#hamburger').getAttribute('aria-expanded'), 'false');
    assert.equal(await mobile.locator('#sidebar').evaluate(element => element.inert), true);
    assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Mobile overflow: ${module}`);
  }
  await mobile.locator('#hamburger').click();
  await mobile.keyboard.press('Escape');
  assert.equal(await mobile.locator('#hamburger').getAttribute('aria-expanded'), 'false');
  assert.equal(await mobile.locator('#hamburger').evaluate(element => element === document.activeElement), true);
  assert.deepEqual(errors, []);
  console.log('All workspaces: mobile navigation, closed-menu focus safety and layout passed');
  console.log('Voyage browser checks passed');
} finally {
  await browser?.close();
  server.closeAllConnections?.();
  await new Promise((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose()));
  const target = resolve(temporary);
  if (!target.startsWith(resolve(tmpdir()) + sep) || !basename(target).startsWith('cc-voyage-')) throw new Error('Unexpected test cleanup path');
  rmSync(target, { recursive: true, force: true });
}
