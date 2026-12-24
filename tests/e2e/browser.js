// Usage: node browser.js <base-url> [screenshot-dir]
// Real-browser checks of what users see. Exit code = number of failures.
const { chromium } = require('playwright');
const [, , J, SHOTS] = process.argv;
const AUTH = 'MediaBrowser Client="e2e", Device="curl", DeviceId="e2e-browser", Version="1.0"';
let TOK, PASS = 0, FAIL = 0;

const ok = (name, cond, detail = '') => { cond ? PASS++ : FAIL++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`); };
async function req(method, path, body) {
  const r = await fetch(J + path, { method, headers: { 'Content-Type': 'application/json', Authorization: AUTH + (TOK ? `, Token="${TOK}"` : '') }, body: body && JSON.stringify(body) });
  return r.status === 204 ? null : r.json();
}
const msg = (text, extra = {}) => ({ text, bg: '#1e3a8a', color: '#ffffff', enabled: true, schedule: { type: 'always' }, routes: [], ...extra });
const setCfg = extra => req('POST', '/JellyFlare/config', { rotationEnabled: true, displayDuration: 300, pauseDuration: 1, bannerHeight: 36, permanentOverride: { enabled: false, activeIndex: -1, entries: [] }, colorPresets: [], rotationMessages: [msg('Hello from JellyFlare')], ...extra });
const maintenance = isActive => req('POST', '/JellyFlare/maintenance', { isActive, message: 'Down for upgrade' });
const bannerShown = p => p.evaluate(() => document.body.classList.contains('jf-banner-active'));
const shot = (p, name) => SHOTS && p.screenshot({ path: `${SHOTS}/${name}.png` });

async function submitLogin(p, user, pw) {
  const manual = p.locator('.btnManual, button:has-text("Manual Login")');
  if (await manual.first().isVisible({ timeout: 5000 }).catch(() => false)) await manual.first().click();
  await p.fill('#txtManualName', user); await p.fill('#txtManualPassword', pw); await p.keyboard.press('Enter');
  await p.waitForURL(u => !u.toString().includes('login'), { timeout: 30000 });
}
async function newPage(b, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, ...opts }); const p = await ctx.newPage();
  p.errors = []; p.on('pageerror', e => p.errors.push(e.message)); return p;
}
async function loggedIn(p) {
  await p.waitForFunction(() => window.ApiClient && ApiClient.getCurrentUserId && ApiClient.getCurrentUserId(), null, { timeout: 30000 });
}

async function bannerAndLayout(b) {
  console.log('== banner');
  const p = await newPage(b);
  await p.goto(`${J}/web/#/login`); await submitLogin(p, 'bob', 'bob123');
  ok('banner shows after in-app login (no reload)', await p.waitForSelector('#jf-jellyflare', { state: 'visible', timeout: 20000 }).then(() => true).catch(() => false));
  await p.waitForTimeout(2000);
  const m = await p.evaluate(() => {
    const r = el => el.getBoundingClientRect();
    const banner = document.getElementById('jf-jellyflare');
    const appBar = [...document.querySelectorAll('header.MuiAppBar-root')].find(e => e.offsetHeight > 0);
    const skin = [...document.querySelectorAll('.skinHeader')].find(e => e.offsetHeight > 0);
    const nav = appBar || skin;
    return { layout: appBar ? 'modern' : skin ? 'legacy' : 'none', bannerBottom: r(banner).bottom, navTop: nav ? r(nav).top : null };
  });
  ok('banner does not cover the nav bar', m.navTop !== null && m.navTop >= m.bannerBottom - 0.5, `${m.layout}: banner bottom ${m.bannerBottom}, nav top ${m.navTop}`);
  await shot(p, 'banner');
  await p.reload(); await loggedIn(p);
  ok('banner shows after a reload', await p.waitForSelector('#jf-jellyflare', { state: 'visible', timeout: 20000 }).then(() => true).catch(() => false));
  ok('script runs once (one banner element)', (await p.locator('#jf-jellyflare').count()) === 1);
  ok('no page errors', p.errors.length === 0, p.errors.join(' | '));
  const state = await p.context().storageState(); await p.context().close(); return state;
}

async function navigation(b, bob) {
  console.log('== navigation');
  const go = async (p, h) => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(1500); };
  // One message at 100%, 1 s pause: any blink while browsing shows up in the class log.
  await setCfg({ pauseDuration: 1 });
  let p = await newPage(b, { storageState: bob }); await p.goto(`${J}/web/`); await loggedIn(p);
  await p.waitForSelector('#jf-jellyflare', { state: 'visible', timeout: 20000 }); await p.waitForTimeout(1000);
  await p.evaluate(() => { window.__off = 0; new MutationObserver(() => { if (!document.body.classList.contains('jf-banner-active')) window.__off++; })
    .observe(document.body, { attributes: true, attributeFilter: ['class'] }); });
  for (const h of ['#/search', '#/home', '#/mypreferencesmenu', '#/home']) await go(p, h);
  ok('banner stays up while browsing (no blink)', (await p.evaluate(() => window.__off)) === 0, `hidden ${await p.evaluate(() => window.__off)} time(s)`);
  await p.context().close();

  await setCfg({ rotationMessages: [msg('Search only', { routes: ['*search*'] })] });
  p = await newPage(b, { storageState: bob }); await p.goto(`${J}/web/`); await loggedIn(p); await p.waitForTimeout(2500);
  const seq = [await bannerShown(p)];
  for (const h of ['#/search', '#/home', '#/search']) { await go(p, h); seq.push(await bannerShown(p)); }
  ok('page filter follows navigation', seq.join() === 'false,true,false,true', `home,search,home,search = ${seq}`);
  await p.context().close();

  // A permanent entry scoped to a page must take over as soon as the user gets there.
  await setCfg({ rotationMessages: [msg('Rotation everywhere')], permanentOverride: { enabled: true, activeIndex: 0, entries: [{ text: 'Permanent on search', bg: '#2e7d32', color: '#ffffff', schedule: { type: 'always' }, routes: ['*search*'] }] } });
  p = await newPage(b, { storageState: bob }); await p.goto(`${J}/web/#/home`); await loggedIn(p); await p.waitForTimeout(2500);
  const text = () => p.evaluate(() => document.body.classList.contains('jf-banner-active') ? document.getElementById('jf-banner-text').textContent : '');
  const texts = [await text()]; await go(p, '#/search'); texts.push(await text()); await go(p, '#/home'); texts.push(await text());
  ok('scoped permanent banner takes over at once', texts.join(' | ') === 'Rotation everywhere | Permanent on search | Rotation everywhere', texts.join(' | '));
  await p.context().close(); await setCfg({});
}

async function adminPageHidesBanner(b) {
  const p = await newPage(b); await p.goto(`${J}/web/#/login`); await submitLogin(p, 'admin', 'admin123');
  await p.waitForSelector('#jf-jellyflare', { state: 'visible', timeout: 20000 });
  await p.evaluate(() => { location.hash = '#/dashboard'; }); await p.waitForTimeout(2000);
  const onDashboard = await bannerShown(p);
  await p.evaluate(() => { location.hash = '#/home'; }); await p.waitForTimeout(2000);
  ok('hidden on the dashboard, back when leaving it', !onDashboard && await bannerShown(p), `dashboard: ${onDashboard}`);
  await p.context().close();
}

async function userMute(b, bob) {
  console.log('== user mute (Display preferences)');
  const p = await newPage(b, { storageState: bob }); await p.goto(`${J}/web/#/mypreferencesmenu`); await loggedIn(p); await p.waitForTimeout(2000);
  await p.locator('a[href*="mypreferencesdisplay"]').first().click();
  const present = await p.waitForSelector('#jf-mute-rotation', { state: 'attached', timeout: 15000 }).then(() => true).catch(() => false);
  ok('mute section injected', present);
  if (!present) { await p.context().close(); return; }
  await p.waitForTimeout(1500);
  const place = await p.evaluate(() => {
    const sec = document.getElementById('jf-mute-rotation').closest('.verticalSection');
    const save = [...sec.parentElement.querySelectorAll('button[type="submit"], .btnSave, .button-submit')][0];
    return { first: sec.parentElement.firstElementChild === sec, saveAfter: !!save && !!(sec.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING) };
  });
  ok('mute section sits above Save, not at the top', !place.first && place.saveAfter, JSON.stringify(place));
  await shot(p, 'user-mute');
  // ponytail: input.click() fires the same change event as a user click. Playwright's own click
  // is unreliable here: 10.11's emby-checkbox input is 1x1 and the page scrolls inside a fixed
  // container, so it can wait forever for "visible" (clicking box, text or label by hand works).
  const setMute = async v => { if ((await p.isChecked('#jf-mute-rotation')) !== v) await p.evaluate(() => document.getElementById('jf-mute-rotation').click()); await p.waitForTimeout(1500); };
  await setMute(true);
  await p.evaluate(() => { location.hash = '#/home'; }); await p.waitForTimeout(2500);
  const mutedShown = await bannerShown(p);
  await p.goto(`${J}/web/#/mypreferencesmenu`); await p.waitForTimeout(2000);
  await p.locator('a[href*="mypreferencesdisplay"]').first().click();
  await p.waitForSelector('#jf-mute-rotation', { state: 'attached', timeout: 15000 });
  const persisted = await p.isChecked('#jf-mute-rotation');
  await setMute(false);
  await p.evaluate(() => { location.hash = '#/home'; }); await p.waitForTimeout(2500);
  ok('muting rotation hides it, unmuting brings it back', !mutedShown && persisted && await bannerShown(p), `muted shown: ${mutedShown}, persisted: ${persisted}`);
  await p.context().close();
}

async function maintenanceOverlay(b) {
  console.log('== maintenance overlay');
  await maintenance(true);
  try {
    const p = await newPage(b);
    await p.goto(`${J}/web/#/login`);
    ok('overlay shows on the login page', await p.waitForSelector('#jf-maintenance-overlay', { state: 'visible', timeout: 20000 }).then(() => true).catch(() => false));
    await shot(p, 'maintenance-login');
    const btn = p.locator('#jf-maintenance-overlay button');
    ok('overlay offers "Administrator sign-in"', (await btn.count()) === 1 && /Administrator sign-in/.test(await btn.innerText()));
    await btn.click();
    ok('button reveals the login form', !(await p.isVisible('#jf-maintenance-overlay')));
    await submitLogin(p, 'admin', 'admin123');
    ok('admin gets the banner after signing in', await p.waitForSelector('#jf-jellyflare', { state: 'visible', timeout: 20000 }).then(() => true).catch(() => false));
    await p.waitForTimeout(1500);
    ok('no overlay for the admin', !(await p.isVisible('#jf-maintenance-overlay')));
    await p.context().close();
  } finally { await maintenance(false); }
  const q = await newPage(b); await q.goto(`${J}/web/#/login`); await q.waitForTimeout(4000);
  ok('no overlay when maintenance is off', !(await q.isVisible('#jf-maintenance-overlay')));
  await q.context().close();
}

async function showChance(b, bob) {
  console.log('== show chance');
  const load = async () => { const p = await newPage(b, { storageState: bob }); await p.goto(`${J}/web/`); await loggedIn(p); await p.waitForTimeout(2500); return p; };
  await setCfg({ rotationShowChance: 50 });
  let shown = 0; const N = 30;
  for (let i = 0; i < N; i++) { const p = await load(); if (await bannerShown(p)) shown++; await p.context().close(); }
  // ponytail: binomial(30, 0.5) falls outside 5..25 with p < 0.0001, so a failure here is a real bug.
  ok('50% rotation shows on about half the loads', shown >= 5 && shown <= 25, `${shown}/${N}`);
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const p = await load(); const seq = [`load:${await bannerShown(p)}`];
    for (const h of ['#/search', '#/home', '#/mypreferencesmenu']) { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(1500); seq.push(`${h}:${await bannerShown(p)}`); }
    runs.push(seq); await p.context().close();
  }
  const changed = runs.filter(s => new Set(s.map(x => x.split(':').pop())).size > 1);
  ok('in-app navigation never re-rolls', changed.length === 0, changed.map(s => s.join(' ')).join(' | '));
  await setCfg({});
}

async function adminPage(b) {
  console.log('== admin page');
  await setCfg({ rotationMessages: [msg('Edit me')], permanentOverride: { enabled: false, activeIndex: -1, entries: [{ text: 'Perm', bg: '#2e7d32', color: '#ffffff', schedule: { type: 'always' }, routes: [] }] } });
  const p = await newPage(b, { viewport: { width: 1280, height: 1400 } });
  await p.goto(`${J}/web/#/login`); await submitLogin(p, 'admin', 'admin123'); await p.waitForTimeout(2000);
  await p.goto(`${J}/web/#/configurationpage?name=JellyFlare`);
  await p.waitForSelector('#rotationShowChance', { state: 'attached', timeout: 30000 }); await p.waitForTimeout(2500);
  const s = await p.evaluate(() => ({
    tabs: [...document.querySelectorAll('.jf-tab')].map(t => t.dataset.tab).join(','),
    loaded: (document.querySelector('.jf-msg-row:not(.jf-perm-row) .msg-text') || {}).value,
    chanceRotation: document.querySelectorAll('.jf-msg-row:not(.jf-perm-row) .msg-chance').length,
    chancePermanent: document.querySelectorAll('.jf-perm-row .msg-chance').length,
    depWarning: (() => { const w = document.getElementById('jf-dep-warning'); return w && w.offsetParent !== null ? document.getElementById('jf-dep-list').textContent : ''; })(),
  }));
  ok('four tabs', s.tabs === 'permanent,rotation,settings,maintenance', s.tabs);
  ok('saved config loaded', s.loaded === 'Edit me');
  ok('show chance only on rotation rows', s.chanceRotation === 1 && s.chancePermanent === 0);
  const info = await req('GET', '/System/Info/Public'); const plugins = await req('GET', '/Plugins');
  const ftActive = plugins.some(x => /file transformation/i.test(x.Name) && x.Status === 'Active');
  const expected = parseInt(info.Version, 10) < 12 && !ftActive ? 'File Transformation' : '';
  ok('dependency warning matches the server', s.depWarning === expected, `shown: "${s.depWarning}", expected: "${expected}"`);
  await p.click('.jf-tab[data-tab="rotation"]'); await shot(p, 'admin-rotation');
  await p.evaluate(() => { document.getElementById('rotationShowChance').value = '35'; document.querySelector('.jf-msg-row:not(.jf-perm-row) .msg-chance').value = '40'; });
  await p.click('[data-role="page"] button[type="submit"]'); await p.waitForTimeout(2500);
  const c = await req('GET', '/JellyFlare/config');
  ok('save from the form persists', `${c.rotationShowChance}/${c.rotationMessages[0].showChance}` === '35/40');
  ok('no page errors', p.errors.length === 0, p.errors.join(' | '));
  await p.context().close(); await setCfg({});
}

// Start from a known state even after an interrupted run: bob has nothing muted.
async function unmuteBob() {
  const bob = await (await fetch(J + '/Users/AuthenticateByName', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: AUTH }, body: JSON.stringify({ Username: 'bob', Pw: 'bob123' }) })).json();
  await fetch(`${J}/DisplayPreferences/jellyflare?userId=${bob.User.Id}&client=jellyflare`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: AUTH + `, Token="${bob.AccessToken}"` },
    body: JSON.stringify({ Id: 'jellyflare', Client: 'jellyflare', CustomPrefs: { muteRotation: '0', mutePermanent: '0' } }) });
}

(async () => {
  TOK = (await req('POST', '/Users/AuthenticateByName', { Username: 'admin', Pw: 'admin123' })).AccessToken;
  await setCfg({});
  await unmuteBob();
  const b = await chromium.launch();
  try {
    const bob = await bannerAndLayout(b);
    await navigation(b, bob);
    await adminPageHidesBanner(b);
    await userMute(b, bob);
    await maintenanceOverlay(b);
    await showChance(b, bob);
    await adminPage(b);
  } catch (e) { ok('browser suite ran to the end', false, e.message.split('\n').slice(0, 6).join(' / ')); }
  await b.close();
  console.log(`== browser: ${PASS} passed, ${FAIL} failed`);
  process.exit(FAIL);
})();
