'use strict';
// Offline tests for server-side/SKILL.md: relay handler and browser caller. No network calls.
// Run: node scripts/test-server-side.cjs
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const doc = fs.readFileSync(path.join(root, 'server-side/SKILL.md'), 'utf8');
const blocks = [...doc.matchAll(/```javascript\n([\s\S]*?)```/g)].map((m) => m[1]);
const serverCode = blocks.find((b) => b.includes('exports.handler'));
const clientCode = blocks.find((b) => b.includes('function fetchServerOffers'));
assert(serverCode && clientCode, 'code blocks not found in server-side/SKILL.md');

const SECRET_KEY = 'TESTKEY-abc123';
const SECRET_TOKEN = '11111/2/TESTTOKEN-xyz';
const baseEnv = {
  P13N_BASE_URL: 'https://us01.p13n.in.treasuredata.com', TD_DATABASE: 'db1', TD_API_KEY: SECRET_KEY,
  PERSONALIZATION_TOKEN: SECRET_TOKEN, ALLOWED_TABLES: 'events', ALLOWED_ORIGIN: 'https://www.example.com', P13N_TIMEOUT_MS: '100',
  PUBLIC_RESPONSE_FIELDS: '{"Welcome":["welcome_message"]}'
};

const loggers = [];
const responses = [];
let passed = 0;

async function check(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}

function loadServer(env, fetchImpl) {
  const logs = [];
  loggers.push(logs);
  const sandbox = {
    exports: {}, process: { env }, fetch: fetchImpl, AbortController, setTimeout, clearTimeout,
    console: { log: (...a) => logs.push(a.join(' ')), error: (...a) => logs.push(a.join(' ')) }
  };
  vm.createContext(sandbox);
  vm.runInContext(serverCode, sandbox);
  return sandbox.exports.handler;
}

function fakeFetch(respond) {
  const calls = [];
  const f = (url, opts) => { calls.push({ url, opts }); return respond(url, opts); };
  return { f, calls };
}
const okJson = (data) => Promise.resolve({ ok: true, status: 200, json: async () => data });
const upstream500 = () => Promise.resolve({ ok: false, status: 500, json: async () => ({ detail: 'SECRET_UPSTREAM_DETAIL' }) });
const hangUntilAbort = (url, opts) => new Promise((_, reject) => {
  opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
});
const ev = (table, body, extra = {}) => ({
  httpMethod: 'POST', pathParameters: { tableName: table },
  body: typeof body === 'string' ? body : JSON.stringify(body), ...extra
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadClient(timeoutMs, fetchImpl, elements) {
  const code = clientCode
    .replace("'PERSONALIZE_API_URL_PLACEHOLDER'", "'https://api.test.example/personalize'")
    .replace('PERSONALIZE_TIMEOUT_MS = 500', 'PERSONALIZE_TIMEOUT_MS = ' + timeoutMs);
  const sandbox = {
    fetch: fetchImpl, AbortController, setTimeout, clearTimeout,
    document: { querySelectorAll: () => elements }, getTdClientId: () => 'cid-0001-abcd'
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox;
}

function el(key, text) {
  return { getAttribute: (n) => (n === 'data-td-attr' ? key : null), textContent: text };
}

(async () => {
  await check('S1 valid request: URL, headers, allowed fields only, offers returned, CORS header', async () => {
    const offers = { Welcome: { attributes: { welcome_message: 'hi' } } };
    const f = fakeFetch(() => okJson({ offers }));
    const handler = loadServer(baseEnv, f.f);
    const res = await handler(ev('events', {
      td_client_id: 'cid-0001-abcd', td_url: 'https://www.example.com/retail', td_path: '/retail',
      email: 'x@example.com', unknown: 'z', product_list: ['a', 'b']
    }));
    assert.equal(res.statusCode, 200);
    assert.equal(JSON.stringify(JSON.parse(res.body)), JSON.stringify({ offers }));
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].url, 'https://us01.p13n.in.treasuredata.com/db1/events');
    assert.equal(f.calls[0].opts.method, 'POST');
    assert.equal(f.calls[0].opts.headers['Content-Type'], 'application/vnd.treasuredata.v1+json');
    assert.equal(f.calls[0].opts.headers.Authorization, 'TD1 ' + SECRET_KEY);
    assert.equal(f.calls[0].opts.headers['WP13n-Token'], SECRET_TOKEN);
    assert.deepEqual(Object.keys(JSON.parse(f.calls[0].opts.body)).sort(), ['product_list', 'td_client_id', 'td_path', 'td_url']);
    assert.equal(res.headers['Access-Control-Allow-Origin'], 'https://www.example.com');
    responses.push(res.body);
  });

  await check('S2 table not on the allow list: 400, no upstream call', async () => {
    const f = fakeFetch(() => okJson({ offers: {} }));
    const res = await loadServer(baseEnv, f.f)(ev('other_table', { td_client_id: 'cid-0001-abcd' }));
    assert.equal(res.statusCode, 400);
    assert.equal(f.calls.length, 0);
  });

  await check('S3 invalid td_client_id (missing, short, spaces, number): each 400', async () => {
    for (const bad of [{}, { td_client_id: 'short' }, { td_client_id: 'has space here' }, { td_client_id: 12345678 }]) {
      const f = fakeFetch(() => okJson({ offers: {} }));
      const res = await loadServer(baseEnv, f.f)(ev('events', bad));
      assert.equal(res.statusCode, 400, JSON.stringify(bad));
      assert.equal(f.calls.length, 0);
    }
  });

  await check('S4 invalid JSON and non-object body: 400', async () => {
    const f = fakeFetch(() => okJson({ offers: {} }));
    const handler = loadServer(baseEnv, f.f);
    assert.equal((await handler(ev('events', '{bad'))).statusCode, 400);
    assert.equal((await handler(ev('events', '[]'))).statusCode, 400);
    assert.equal(f.calls.length, 0);
  });

  await check('S5 oversized string and non-string list item: 400', async () => {
    const f = fakeFetch(() => okJson({ offers: {} }));
    const handler = loadServer(baseEnv, f.f);
    const big = await handler(ev('events', { td_client_id: 'cid-0001-abcd', td_url: 'x'.repeat(2049) }));
    const badList = await handler(ev('events', { td_client_id: 'cid-0001-abcd', product_list: [{ a: 1 }] }));
    assert.equal(big.statusCode, 400);
    assert.equal(badList.statusCode, 400);
    assert.equal(f.calls.length, 0);
  });

  await check('S6 upstream error: 200 with empty offers; upstream body not returned', async () => {
    const f = fakeFetch(upstream500);
    const res = await loadServer(baseEnv, f.f)(ev('events', { td_client_id: 'cid-0001-abcd' }));
    assert.equal(res.statusCode, 200);
    assert.equal(JSON.stringify(JSON.parse(res.body)), JSON.stringify({ offers: {} }));
    assert(!res.body.includes('SECRET_UPSTREAM_DETAIL'));
    responses.push(res.body);
  });

  await check('S7 upstream timeout: 200 with empty offers, within the time limit', async () => {
    const f = fakeFetch(hangUntilAbort);
    const started = Date.now();
    const res = await loadServer(baseEnv, f.f)(ev('events', { td_client_id: 'cid-0001-abcd' }));
    assert.equal(res.statusCode, 200);
    assert.equal(JSON.stringify(JSON.parse(res.body)), JSON.stringify({ offers: {} }));
    assert(Date.now() - started < 1000, 'timeout not enforced');
  });

  await check('S8 network error: 200 with empty offers', async () => {
    const f = fakeFetch(() => Promise.reject(new Error('socket hang up')));
    const res = await loadServer(baseEnv, f.f)(ev('events', { td_client_id: 'cid-0001-abcd' }));
    assert.equal(res.statusCode, 200);
    assert.equal(JSON.stringify(JSON.parse(res.body)), JSON.stringify({ offers: {} }));
  });

  await check('S9 missing configuration: 500, no upstream call', async () => {
    const env = { ...baseEnv };
    delete env.TD_API_KEY;
    const f = fakeFetch(() => okJson({ offers: {} }));
    const res = await loadServer(env, f.f)(ev('events', { td_client_id: 'cid-0001-abcd' }));
    assert.equal(res.statusCode, 500);
    assert.equal(f.calls.length, 0);
  });

  await check('S10 GET request: 405, no upstream call', async () => {
    const f = fakeFetch(() => okJson({ offers: {} }));
    const res = await loadServer(baseEnv, f.f)(ev('events', { td_client_id: 'cid-0001-abcd' }, { httpMethod: 'GET' }));
    assert.equal(res.statusCode, 405);
    assert.equal(f.calls.length, 0);
  });

  await check('S11 no ALLOWED_ORIGIN: no CORS header', async () => {
    const env = { ...baseEnv };
    delete env.ALLOWED_ORIGIN;
    const f = fakeFetch(() => okJson({ offers: {} }));
    const res = await loadServer(env, f.f)(ev('events', { td_client_id: 'cid-0001-abcd' }));
    assert.equal(res.headers['Access-Control-Allow-Origin'], undefined);
  });

  await check('S12a private sensitive/unlisted attributes are not relayed to browser', async () => {
    const f = fakeFetch(() => okJson({ offers: {
      Welcome: { attributes: { welcome_message: 'safe', email: 'secret@example.com', extra: { nested: 'secret' } } },
      PrivateOnly: { attributes: { secret: 'hidden' } }
    } }));
    const res = await loadServer(baseEnv, f.f)(ev('events', { td_client_id: 'cid-0001-abcd' }));
    assert.deepEqual(JSON.parse(res.body), { offers: { Welcome: { attributes: { welcome_message: 'safe' } } } });
  });

  await check('S12b missing, invalid or non-object public allow list returns empty offers', async () => {
    for (const setting of [undefined, '{bad', 'null', '[]']) {
      const env = { ...baseEnv };
      if (setting === undefined) delete env.PUBLIC_RESPONSE_FIELDS;
      else env.PUBLIC_RESPONSE_FIELDS = setting;
      const f = fakeFetch(() => okJson({ offers: { Welcome: { attributes: { welcome_message: 'hidden' } } } }));
      const res = await loadServer(env, f.f)(ev('events', { td_client_id: 'cid-0001-abcd' }));
      assert.deepEqual(JSON.parse(res.body), { offers: {} });
    }
  });

  await check('S12 secrets never appear in any response or log', async () => {
    for (const text of [...responses, ...loggers.flat()]) {
      assert(!String(text).includes(SECRET_KEY), 'API key leaked');
      assert(!String(text).includes(SECRET_TOKEN), 'token leaked');
    }
  });

  await check('C1 browser: success calls back once with offers', async () => {
    const f = fakeFetch(() => okJson({ offers: { X: { attributes: { msg: 'hi' } } } }));
    const sb = loadClient(50, f.f, []);
    const results = [];
    sb.fetchServerOffers('events', { td_client_id: 'cid-0001-abcd' }, (o) => results.push(o));
    await sleep(20);
    assert.equal(results.length, 1);
    assert.equal(JSON.stringify(results[0]), JSON.stringify({ X: { attributes: { msg: 'hi' } } }));
    assert.equal(f.calls[0].url, 'https://api.test.example/personalize/events');
  });

  await check('C2 browser: timeout calls back once with empty offers and aborts', async () => {
    const f = fakeFetch(hangUntilAbort);
    const sb = loadClient(50, f.f, []);
    const results = [];
    sb.fetchServerOffers('events', {}, (o) => results.push(o));
    await sleep(120);
    assert.equal(results.length, 1);
    assert.equal(JSON.stringify(results[0]), '{}');
    assert.equal(f.calls[0].opts.signal.aborted, true);
  });

  await check('C3 browser: network failure calls back once with empty offers', async () => {
    const f = fakeFetch(() => Promise.reject(new Error('net')));
    const sb = loadClient(50, f.f, []);
    const results = [];
    sb.fetchServerOffers('events', {}, (o) => results.push(o));
    await sleep(20);
    assert.equal(results.length, 1);
    assert.equal(JSON.stringify(results[0]), '{}');
  });

  await check('C4 browser: late response after timeout does not call back a second time', async () => {
    const f = fakeFetch(() => new Promise((res) => setTimeout(() => res({ ok: true, json: async () => ({ offers: { A: {} } }) }), 120)));
    const sb = loadClient(50, f.f, []);
    const results = [];
    sb.fetchServerOffers('events', {}, (o) => results.push(o));
    await sleep(200);
    assert.equal(results.length, 1);
    assert.equal(JSON.stringify(results[0]), '{}');
  });

  await check('C5 applyOffers: text only, no HTML interpretation, unmatched elements unchanged, objects ignored', async () => {
    const elements = [el('msg', 'default'), el('name', 'fallback'), el('raw', 'x')];
    const sb = loadClient(50, fakeFetch(() => okJson({})).f, elements);
    sb.applyOffers({ O: { attributes: { msg: '<img src=x onerror=alert(1)>', raw: { nested: 1 } } } });
    assert.equal(elements[0].textContent, '<img src=x onerror=alert(1)>');
    assert.equal(elements[1].textContent, 'fallback');
    assert.equal(elements[2].textContent, 'x');
  });

  await check('C6 applyOffers: numeric values become text', async () => {
    const elements = [el('count', '')];
    const sb = loadClient(50, fakeFetch(() => okJson({})).f, elements);
    sb.applyOffers({ O: { attributes: { count: 3 } } });
    assert.equal(elements[0].textContent, '3');
  });

  await check('static: server code never logs the body, key, or token', async () => {
    assert(!/console\.(log|error)\([^)]*(TD_API_KEY|PERSONALIZATION_TOKEN|body|input)/.test(serverCode));
  });

  await check('static: browser code never uses innerHTML', async () => {
    assert(!/innerHTML/.test(clientCode));
  });

  console.log(`\n${passed} checks passed (offline; no network).`);
})().catch((e) => {
  console.error('FAILED:', e && e.message);
  process.exitCode = 1;
});
