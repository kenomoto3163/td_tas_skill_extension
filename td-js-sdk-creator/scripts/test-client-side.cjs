'use strict';
// Extracts the current Public RT 2.0 examples; all fetch calls and clocks are mocked.
// Run: node scripts/test-client-side.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const text = fs.readFileSync(path.join(__dirname, '../client-side/SKILL.md'), 'utf8');
const blocks = [...text.matchAll(/```javascript\n([\s\S]*?)```/g)].map(m => m[1]);
const library = blocks.find(s => s.includes('function createRtPublicClient'));
const example = blocks.find(s => s.includes('var requestRtOffers'));
assert(library && example);
const object = v => JSON.parse(JSON.stringify(v));
const drain = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const good = {
  confirmed: true, baseUrl: 'https://us01.p13n.in.treasuredata.com',
  database: 'test_db', table: 'events', writeKey: 'test-browser-write-key',
  token: '123/4/test-public-token', tokenType: 'public', keyType: 'write-only', timeoutMs: 500
};
const payload = { td_client_id: 'test-visitor-01', td_path: '/shop' };
let count = 0;
async function check(name, fn) { await fn(); console.log('PASS ' + name); count++; }
function setup(overrides = {}, mode = 'success', noAbort = false) {
  const calls = [], logs = [], timers = new Map();
  let next = 0, resolveFetch;
  const node = { textContent: 'default content' };
  const sb = {
    URL, AbortController: noAbort ? undefined : AbortController,
    console: { log: (...a) => logs.push(a), error: (...a) => logs.push(a) },
    setTimeout(fn) { const id = ++next; timers.set(id, fn); return id; },
    clearTimeout(id) { timers.delete(id); },
    fetch(url, options) {
      calls.push({ url, options });
      if (mode === 'throw') throw Error('sync failure');
      if (mode === 'cors') return Promise.reject(TypeError('CORS rejected'));
      if (mode === 'pending') return new Promise(resolve => { resolveFetch = resolve; });
      return Promise.resolve({ ok: mode !== '4xx', json: () => mode === 'json-error' ? Promise.reject(Error('bad JSON')) : Promise.resolve({ offers: { Public: { attributes: { message: 'hello' } } } }) });
    },
    document: { getElementById: () => node },
    location: { origin: 'https://site.example', pathname: '/shop' },
    getNonPiiVisitorId: () => 'test-visitor-01'
  };
  vm.createContext(sb);
  vm.runInContext(library, sb);
  const config = { ...good, ...overrides };
  const request = sb.createRtPublicClient(config);
  return {
    sb, request, calls, logs, timers, node,
    tick() { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); },
    answer(data) { assert(resolveFetch); resolveFetch({ ok: true, json: async () => data }); }
  };
}
(async () => {
  await check('Public /public URL, POST, write-only header, public token, CORS mode', async () => {
    const r = setup(); const result = await r.request('pv1', payload);
    assert.equal(r.calls.length, 1);
    const c = r.calls[0];
    assert.equal(c.url, good.baseUrl + '/public/test_db/events');
    assert.equal(c.options.method, 'POST');
    assert.equal(c.options.headers['Content-Type'], 'application/vnd.treasuredata.v1+json');
    assert.equal(c.options.headers.Authorization, 'TD1 ' + good.writeKey);
    assert.equal(c.options.headers['WP13n-Token'], good.token);
    assert.equal(c.options.mode, 'cors'); assert.equal(c.options.credentials, 'omit');
    assert.deepEqual(JSON.parse(c.options.body), payload);
    assert.equal(result.Public.attributes.message, 'hello'); assert.equal(r.timers.size, 0);
    assert.equal(r.logs.length, 0);
  });
  for (const region of ['ap01', 'eu01']) {
    await check('Documented regional endpoint: ' + region, async () => {
      const r = setup({ baseUrl: 'https://' + region + '.p13n.in.treasuredata.com/' });
      await r.request('pv1', payload);
      assert(r.calls[0].url.includes('.com/public/')); assert(!r.calls[0].url.includes('.com//public'));
    });
  }
  const invalid = [
    ['not confirmed', { confirmed: false }], ['private token type', { tokenType: 'private' }],
    ['read key type', { keyType: 'read' }], ['admin key type', { keyType: 'admin' }],
    ['key placeholder', { writeKey: 'YOUR_KEY' }], ['token placeholder', { token: '1/2/PLACEHOLDER' }],
    ['database placeholder', { database: 'YOUR_DB' }], ['empty key', { writeKey: '' }],
    ['invalid token shape', { token: 'not-a-formatted-token' }], ['invalid table path', { table: '../events' }],
    ['unsupported AP02', { baseUrl: 'https://ap02.p13n.in.treasuredata.com' }],
    ['non-TD host', { baseUrl: 'https://evil.example' }], ['http', { baseUrl: 'http://us01.p13n.in.treasuredata.com' }],
    ['userinfo', { baseUrl: 'https://user@us01.p13n.in.treasuredata.com' }],
    ['private or full path', { baseUrl: good.baseUrl + '/test_db/events' }], ['zero timeout', { timeoutMs: 0 }]
  ];
  for (const [label, config] of invalid) await check('Refuse config: ' + label, async () => {
    const r = setup(config); assert.deepEqual(object(await r.request('pv1', payload)), {}); assert.equal(r.calls.length, 0);
  });
  for (const [label, body] of [
    ['missing ID', {}], ['empty ID', { td_client_id: '' }], ['array body', []],
    ['email', { ...payload, email: 'test@example.com' }],
    ['hashed PII', { ...payload, hashedmailaddress: 'not-forwarded' }],
    ['unknown field', { ...payload, extra: 'data' }],
    ['oversized string', { ...payload, td_path: 'a'.repeat(2049) }],
    ['nested product object', { ...payload, product_list: [{ id: 1 }] }]
  ]) await check('Refuse unsafe/invalid body: ' + label, async () => {
    const r = setup(); assert.deepEqual(object(await r.request('pv1', body)), {}); assert.equal(r.calls.length, 0);
  });
  await check('Same event key -> same Promise and a single POST; later event -> new POST', async () => {
    const r = setup(); const a = r.request('pv1', payload), b = r.request('pv1', payload);
    assert.equal(a, b); await a; await r.request('pv1', payload); assert.equal(r.calls.length, 1);
    await r.request('route2', payload); assert.equal(r.calls.length, 2);
  });
  for (const mode of ['4xx', 'cors', 'json-error', 'throw']) await check(mode + ' -> default offers without retry/logging', async () => {
    const r = setup({}, mode); assert.deepEqual(object(await r.request('pv1', payload)), {});
    assert.equal(r.calls.length, 1); assert.equal(r.logs.length, 0); assert.equal(r.timers.size, 0);
  });
  for (const noAbort of [false, true]) await check('Timeout and late response settle once (AbortController absent=' + noAbort + ')', async () => {
    const r = setup({}, 'pending', noAbort);
    let callbacks = 0;
    const promise = r.request('pv1', payload).then(x => { callbacks++; return x; });
    await drain(); assert.equal(r.calls.length, 1);
    r.tick(); assert.deepEqual(object(await promise), {});
    if (!noAbort) assert.equal(r.calls[0].options.signal.aborted, true);
    r.answer({ offers: { Late: { attributes: { message: 'late' } } } });
    await drain(); assert.equal(callbacks, 1); assert.equal(r.calls.length, 1);
  });
  await check('Public redaction leaves section blank, no second/private request', async () => {
    const r = setup({}, 'pending'); const promise = r.request('pv1', payload); await drain();
    r.answer({ offers: { Redacted: {}, Public: { attributes: { message: 'ok' } } } });
    const result = await promise;
    assert.deepEqual(object(result.Redacted), {}); assert.equal(r.calls.length, 1);
  });
  await check('Example renders only the configured alias as literal text; blank response preserves default', async () => {
    const r = setup(); const rendered = [];
    r.sb.createRtPublicClient = () => () => Promise.resolve({ 'Welcome Banner': { attributes: { welcome_message: '<b>literal</b>' } } });
    vm.runInContext(example, r.sb); await drain(); rendered.push(r.node.textContent);
    r.sb.createRtPublicClient = () => () => Promise.resolve({ 'Welcome Banner': {} });
    r.node.textContent = 'default'; vm.runInContext(example, r.sb); await drain();
    assert.deepEqual(rendered, ['<b>literal</b>']); assert.equal(r.node.textContent, 'default');
    assert(!example.includes('innerHTML'));
  });
  console.log('\n' + count + ' checks passed (offline mocks; no external sends).');
})().catch(e => { console.error(e); process.exitCode = 1; });
