'use strict';
// Offline checks of consent start-up, regional PAPI config and non-PII event extraction.
// Run: node scripts/test-web-sdk.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const doc = fs.readFileSync(path.join(root, 'web-sdk/SKILL.md'), 'utf8');
const migration = fs.readFileSync(path.join(root, 'web-sdk/migration-from-js-sdk.md'), 'utf8');
const blocks = [...doc.matchAll(/```javascript\n([\s\S]*?)```/g)].map(m => m[1]);
function one(marker) {
  const selected = blocks.filter(s => s.includes(marker));
  assert.equal(selected.length, 1, marker);
  return selected[0];
}
const init = one('var td = new Treasure');
const pv = one('var firePageviewOnce');
const execution = one('function startWebTrackingAfterConsent');
const convert = one('function toWebRtEvent');
function setup(opts = {}) {
  const calls = [];
  let config, ready, ssc;
  const ctx = {
    Treasure: function (cfg) {
      config = cfg;
      this.setSignedMode = () => calls.push('signed');
      this.collectTags = () => calls.push('collect');
      this.ready = fn => { calls.push('ready'); if (opts.delayReady) ready = fn; else fn(); };
      this.fetchServerCookie = (ok, fail) => {
        calls.push('ssc');
        if (opts.delaySSC) ssc = ok;
        else if (opts.sscFail) fail('down');
        else ok('test-ssc-id');
      };
      this.trackEvent = (table, payload) => calls.push({ table, payload });
    },
    safeRun: fn => fn(),
    startClickTracking: () => calls.push('clicks'),
    execIdSync: () => calls.push('idSync'),
    callProfileApi: () => calls.push('papi')
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const testInit = init
    .replace("'YOUR_REGION_CDP_HOST'", "'cdp-tokyo.in.treasuredata.com'")
    .replace('var SSC_ENABLED = true;', 'var SSC_ENABLED = ' + !opts.noSSC + ';');
  vm.runInContext(testInit + '\nvar tdSscId = null;\n' + pv + '\n' + execution + '\n' + convert, ctx);
  return {
    ctx, calls, config,
    start(value) { ctx.startWebTrackingAfterConsent(value); },
    laterReady() { assert(ready); ready(); },
    laterSSC() { assert(ssc); ssc('late-ssc-id'); }
  };
}
let count = 0;
function check(name, fn) { fn(); console.log('PASS ' + name); count++; }
const events = r => r.calls.filter(x => typeof x === 'object');
check('Init is anonymous; does not start automatically; Tokyo PAPI config is retained', () => {
  const r = setup();
  assert.equal(r.config.startInSignedMode, false);
  assert.equal(r.config.cdpHost, 'cdp-tokyo.in.treasuredata.com');
  assert.equal(r.calls.length, 0);
  assert(migration.includes("cdpHost: 'cdp-tokyo.in.treasuredata.com'"));
  assert(!migration.includes('`cdpHost` / `sscServer` / `pvTable` を外す'));
});
check('Denied/unresolved consent does not sign, collect, fetch SSC, or send PV', () => {
  const r = setup();
  for (const v of [false, undefined, null, 'true']) r.start(v);
  r.ctx.firePageviewOnce();
  assert.deepEqual(r.calls, []);
});
check('Affirmative consent signs before SSC, sends one PV then starts independent integrations', () => {
  const r = setup(); r.start(true);
  assert(r.calls.indexOf('signed') < r.calls.indexOf('ssc'));
  assert(r.calls.indexOf('collect') < r.calls.indexOf('ready'));
  assert.equal(events(r).length, 1);
  assert.equal(events(r)[0].table, 'events');
  assert.equal(events(r)[0].payload.event_name, 'page_view');
  assert.equal(r.calls.filter(x => x === 'papi').length, 1);
  assert.equal(r.ctx.tdSscId, 'test-ssc-id');
});
check('SSC disabled still requires consent, then sends one PV without SSC call', () => {
  const r = setup({ noSSC: true });
  assert.equal(r.calls.length, 0);
  r.start(true);
  assert(!r.calls.includes('ssc'));
  assert.equal(events(r).length, 1);
});
check('SSC failure after consent still sends exactly one PV', () => {
  const r = setup({ sscFail: true }); r.start(true);
  assert.equal(events(r).length, 1); assert.equal(r.ctx.tdSscId, null);
});
check('Repeated consent events do not bind or send twice', () => {
  const r = setup(); r.start(true); r.start(true); r.ctx.firePageviewOnce();
  assert.equal(events(r).length, 1);
  assert.equal(r.calls.filter(x => x === 'collect').length, 1);
  assert.equal(r.calls.filter(x => x === 'papi').length, 1);
});
check('Withdrawal while ready is pending stops SSC and PV', () => {
  const r = setup({ delayReady: true }); r.start(true);
  r.ctx.tdWebTrackingConsent = false;
  r.laterReady(); assert(!r.calls.includes('ssc')); assert.equal(events(r).length, 0);
});
check('Withdrawal while SSC is pending stops callback PV and integrations', () => {
  const r = setup({ delaySSC: true }); r.start(true);
  r.ctx.tdWebTrackingConsent = false;
  r.laterSSC(); assert.equal(events(r).length, 0); assert(!r.calls.includes('papi'));
  assert.equal(r.ctx.tdSscId, null);
});
check('Unselected or missing GA4 event is not forwarded', () => {
  const r = setup();
  for (const x of [null, {}, { event: 'unexpected' }]) assert.equal(r.ctx.toWebRtEvent(x), null);
});
check('Top-level event fields exclude email, hashed PII, user_properties and arbitrary data', () => {
  const r = setup();
  const output = r.ctx.toWebRtEvent({ event: 'login', method: 'email', email: 'test@example.com',
    hashedmailaddress: 'not-forwarded', user_properties: { user_id: 'not-forwarded' }, gtm: { id: 1 } });
  assert.deepEqual(JSON.parse(JSON.stringify(output)), { event_name: 'login', method: 'email' });
});
check('Nested item fields are explicitly filtered; invalid numeric values are dropped', () => {
  const r = setup();
  const output = r.ctx.toWebRtEvent({ event: 'purchase', revenue: Infinity, price: 10, items: [
    { item_id: 'SKU-1', price: 10, email: 'test@example.com', hidden: 'not-forwarded' }
  ] });
  assert.equal(output.price, 10); assert.equal(output.revenue, undefined);
  assert.deepEqual(JSON.parse(output.items), [{ item_id: 'SKU-1', price: 10 }]);
});
console.log('\n' + count + ' checks passed (offline mocks; no external sends).');
