import assert from 'node:assert/strict';
import { chromium } from 'playwright';

export async function browserLearner({ local, origin, href, linkId, call, routes, origins }) {
  const browser = await chromium.launch({ headless: true, ...(process.env.FOXXI_BROWSER_CHANNEL ? { channel: process.env.FOXXI_BROWSER_CHANNEL } : {}) });
  const context = async () => {
    const ctx = await browser.newContext({ serviceWorkers: 'block', ignoreHTTPSErrors: true });
    await ctx.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    return ctx;
  };
  try {
    const old = await context();
    const learner = await old.newPage();
    await learner.goto(href);
    assert.equal(await learner.getByRole('heading', { name: 'Foxxi Learning Link' }).isVisible(), true);
    assert.equal((await (await call('report', { linkId })).response.json()).attempts.length, 0);
    const denied = await old.request.post(local + '/agent/learning-links/report', { data: { linkId } });
    assert.equal(denied.status(), 401);
    await learner.getByRole('button', { name: 'Start learning' }).click();
    try { await learner.getByRole('heading', { name: 'Intro' }).waitFor({ timeout: 5000 }); } catch { throw new Error(JSON.stringify({ routes, origins, destination: learner.url(), body: (await learner.locator('body').innerText()).slice(0,150) })); }
    assert.match(await learner.locator('main').innerText(), /Synthetic v1/);
    assert.ok(routes.some(([method, path, status]) => method === 'POST' && path.endsWith('/launch') && status === 303));
    const replaced = await call('replace', { course: 'v2', linkId, expectedVersion: 1 });
    assert.equal((await replaced.response.json()).href, href);
    await learner.getByRole('textbox', { name: 'What timer?' }).fill('37 seconds');
    await learner.getByRole('button', { name: 'Continue' }).click();
    await learner.getByRole('heading', { name: 'Course complete' }).waitFor();
    assert.match(await learner.locator('main').innerText(), /Score: 100%/);
    const next = await context();
    const fresh = await next.newPage();
    await fresh.goto(href);
    await fresh.getByRole('button', { name: 'Start learning' }).click();
    await fresh.getByRole('heading', { name: 'Intro' }).waitFor();
    assert.match(await fresh.locator('main').innerText(), /Synthetic v2/);
    const result = await (await call('report', { linkId })).response.json();
    assert.equal(result.attempts.length, 2);
    assert.equal(result.attempts[0].version, 1);
    assert.equal(result.attempts[0].outcome.score, 1);
    assert.equal(result.attempts[1].version, 2);
    assert.equal(result.attempts[1].outcome, null);
    assert.ok(origins.length >= 3 && origins.every(value => value === origin));
    console.log('Real browser learner: preview did not count, guest report denied, stable URL, v1 100%, new context v2.');
  } finally { await browser.close(); }
}

export async function browserDefaultOff(url) {
  const target = new URL(url);
  assert.equal(target.hostname, '127.0.0.1');
  const browser = await chromium.launch({ headless: true, ...(process.env.FOXXI_BROWSER_CHANNEL ? { channel: process.env.FOXXI_BROWSER_CHANNEL } : {}) });
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.route('**/*', route => route.request().url() === url ? route.continue() : route.abort());
    const page = await context.newPage();
    assert.equal((await page.goto(url)).status(), 404);
    console.log('Real browser: unconfigured Foxxi learner route returned 404.');
  } finally { await browser.close(); }
}
