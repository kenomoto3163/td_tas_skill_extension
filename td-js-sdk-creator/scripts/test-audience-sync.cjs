'use strict';
// Offline regression: extracts current skill examples; no SDK downloads or vendor requests.
// Run: node scripts/test-audience-sync.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const blocks = name => [...read(name).matchAll(/```javascript\n([\s\S]*?)```/g)].map(m => m[1]);
const one = (items, marker) => {
  const matches = items.filter(s => s.includes(marker));
  assert.equal(matches.length, 1, marker);
  return matches[0];
};
const audience = blocks('audience-sync/SKILL.md');
const utility = one(blocks('SKILL.md'), 'var TD_PLACEHOLDER_PATTERN');
const session = one(blocks('session-management/SKILL.md'), 'var tdStorage =');
const web = blocks('web-sdk/SKILL.md');
const originalCall = one(audience, 'function callProfileApi()');
const commonCallStart = originalCall.indexOf('function callProfileApi()');
const commonCallEnd = originalCall.indexOf('\nfunction normalizeSegmentId');
assert(commonCallStart >= 0 && commonCallEnd > commonCallStart);
const oldCall = originalCall.slice(commonCallStart, commonCallEnd).trim();
const oldGtm = one(audience, 'function syncGtmSegments(');
let checks = 0;
function check(label, fn) {
  fn();
  checks++;
  console.log('PASS ' + label);
}
function create(branch, opts = {}) {
  let code = audience.join('\n');
  if (branch === 'web') {
    code = code.replace(oldCall, one(web, 'function callProfileApi()').trim());
    code = code.replace(oldGtm, one(web, 'function syncGtmSegments('));
    code = one(web, 'function getTdIdForHandoff()') + '\n' + code;
  }
  const values = { AUDIENCE_TOKEN: 'test-token', LOOKUP_KEY: 'cookie', EVENT_NAME: 'test_segments', YOUR_ACCOUNT_ID: 'test-account', NUMBER_ACCORDING_TO_YOUR_ENVIRONMENT: 'test-number' };
  for (const [key, value] of Object.entries(values)) code = code.split("'" + key + "'").join(JSON.stringify(value));
  // Remove TikTok exactly as generation does when this destination was not selected.
  if (opts.disabled) code = code.replace('  safeRun(function () { syncTikTokSegments(segIds); });', '');
  const store = { ...opts.store };
  const counts = { pv: 0, papi: 0, meta: 0, dlpo: 0, gam: 0 };
  const tt = [], dl = [], timers = new Map();
  let timerId = 0, success, error;
  const storage = {
    getItem(k) { if (opts.storageBroken) throw Error('storage disabled'); return store[k] ?? null; },
    setItem(k, v) { if (opts.storageBroken) throw Error('storage disabled'); store[k] = String(v); },
    removeItem(k) { if (opts.storageBroken) throw Error('storage disabled'); delete store[k]; }
  };
  const td = {
    getUUID: () => 'test-client-id',
    fetchUserSegments(args, ok, fail) { counts.papi++; success = ok; error = fail; },
    // Intentionally never invoke PV success callbacks: PAPI must still start.
    trackPageview() { counts.pv++; }, trackEvent() { counts.pv++; }
  };
  const context = {
    td, sessionStorage: storage, URLSearchParams, location: { search: '' },
    document: { cookie: opts.noId ? '' : '_td=test-client-id', referrer: '' },
    console: { log() {} },
    setTimeout(fn) { const id = ++timerId; timers.set(id, fn); return id; },
    clearTimeout(id) { timers.delete(id); },
    dataLayer: { push(x) { dl.push(x); } },
    fbq() { counts.meta++; },
    $: { getScript() { counts.dlpo++; } },
    googletag: { cmd: { push(fn) { fn(); } }, pubads: () => ({ setTargeting() { counts.gam++; } }), enableServices() {} }
  };
  if (!opts.noTtq) context.ttq = opts.noTrack ? {} : { track(event, payload) {
    if (opts.ttThrows) throw Error('TikTok error');
    tt.push({ event, payload });
  } };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(utility + '\n' + session + '\n' + code, context);
  const pv = branch === 'js' ? "td.trackPageview('test_pageviews');" : "td.trackEvent('events', { event_name: 'page_view' });";
  // Follows each branch's generation order, without relying on PV callbacks.
  vm.runInContext(pv + '\nsafeRun(callProfileApi);', context);
  return {
    counts, store, tt, dl,
    respond(ids) { assert(success, 'PAPI not called'); success([{ values: ids }]); },
    respondRaw(value) { assert(success); success(value); },
    fail() { assert(error); error(Error('PAPI error')); },
    timeout() { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); },
    run(script) { vm.runInContext(script, context); }
  };
}
function idsFrom(r) { return r.tt.flatMap(x => x.payload.td_segment_id.split(',')); }
for (const branch of ['js', 'web']) {
  const title = branch === 'js' ? 'td-js-sdk' : 'td-web-sdk';
  for (const size of [0, 1, 6, 7, 13]) {
    check(title + ': ' + size + ' ids and no duplicate on repeated response', () => {
      const r = create(branch);
      const ids = Array.from({ length: size }, (_, i) => 's' + i);
      r.respond(ids);
      assert.equal(r.counts.pv, 1);
      assert.equal(r.counts.papi, 1);
      assert.equal(r.tt.length, Math.ceil(size / 6));
      assert.deepEqual(idsFrom(r), ids);
      assert(r.tt.every(x => x.event === 'event_tracking'));
      r.respond(ids);
      assert.equal(r.tt.length, Math.ceil(size / 6));
    });
  }
  check(title + ': changed result sends only the latest ids', () => {
    const r = create(branch, { store: { td_segment_ids: '["old"]' } });
    assert.equal(r.tt.length, 0);
    r.respond(['new']);
    assert.deepEqual(idsFrom(r), ['new']);
    assert.equal(r.store.td_segment_ids, '["new"]');
  });
  check(title + ': PAPI error sends cache once', () => {
    const r = create(branch, { store: { td_segment_ids: '["cached"]' } });
    r.fail(); r.fail(); r.timeout();
    assert.deepEqual(idsFrom(r), ['cached']);
  });
  check(title + ': timeout then late response updates cache only', () => {
    const r = create(branch, { store: { td_segment_ids: '["cached"]' } });
    r.timeout(); r.respond(['latest']);
    assert.deepEqual(idsFrom(r), ['cached']);
    assert.equal(r.store.td_segment_ids, '["latest"]');
  });
  check(title + ': empty result clears cache and sends nothing', () => {
    const r = create(branch, { store: { td_segment_ids: '["cached"]' } });
    r.respond([]); r.timeout();
    assert.equal(r.tt.length, 0);
    assert.equal(r.store.td_segment_ids, undefined);
  });
  for (const opts of [{ noTtq: true }, { noTrack: true }, { ttThrows: true }]) {
    check(title + ': Pixel unavailable/error does not stop other destinations ' + JSON.stringify(opts), () => {
      const r = create(branch, opts); r.respond(['s1']);
      assert.equal(r.tt.length, 0);
      assert.equal(r.dl.length, 1);
      assert.equal(r.counts.meta, 1);
      assert.equal(r.counts.dlpo, 1);
      assert.equal(r.counts.gam, 1);
    });
  }
  check(title + ': unselected TikTok sends nothing', () => {
    const r = create(branch, { disabled: true }); r.respond(['s1']);
    assert.equal(r.tt.length, 0); assert.equal(r.dl.length, 1);
  });
  check(title + ': storage disabled preserves PAPI and TikTok', () => {
    const r = create(branch, { storageBroken: true }); r.respond(['s1']);
    assert.equal(r.counts.pv, 1); assert.deepEqual(idsFrom(r), ['s1']);
  });
  check(title + ': duplicate and empty values removed by common normalization', () => {
    const r = create(branch); r.respond(['s1', 's1', '', null, undefined, 's2']);
    assert.deepEqual(idsFrom(r), ['s1', 's2']);
  });
  check(title + ': custom TikTok event name', () => {
    const r = create(branch); r.run("TIKTOK_EVENT_NAME = 'custom_segments';"); r.respond(['s1']);
    assert.equal(r.tt[0].event, 'custom_segments');
  });
}
console.log('\n' + checks + ' checks passed (offline mocks; no external sends).');
