#!/usr/bin/env node
/** Offline compatibility gate for the exact, security-overridden runtime.
 * Usage: node /trusted/path/verify-tdx-runtime.mjs /runtime/path 2026.10.10
 * Only test fixtures and mocked SDK clients are used; network access is denied.
 */
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { spawnSync } from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';

const runtime = resolve(process.argv[2] || '.');
const expectedVersion = process.argv[3];
assert.match(expectedVersion || '', /^\d+\.\d+\.\d+$/, 'An exact tdx version is required');
const root = await mkdtemp(join(tmpdir(), 'tdx-runtime-check-'));
const home = join(root, 'home');
const deny = () => { throw new Error('Network access is forbidden in runtime compatibility checks'); };
for (const [module, names] of [[http, ['request', 'get']], [https, ['request', 'get']],
  [net, ['connect', 'createConnection']], [tls, ['connect']]]) {
  for (const name of names) module[name] = deny;
}
globalThis.fetch = deny;
syncBuiltinESMExports();
const savedHome = process.env.HOME;
try {
  await mkdir(home);
  // Never let SDK imports use the operator's real profile or credentials.
  for (const name of Object.keys(process.env)) {
    if (/^(TDX_|TD_|AWS_|GOOGLE_|AZURE_|ANTHROPIC_|OPENAI_)/.test(name)) delete process.env[name];
  }
  process.env.HOME = home;
  process.env.XDG_CONFIG_HOME = join(home, '.config');
  const req = createRequire(join(runtime, 'package.json'));
  const policyPath = join(dirname(fileURLToPath(import.meta.url)), 'tdx-runtime-package.json');
  const policy = JSON.parse(await readFile(policyPath, 'utf8'));
  for (const name of ['tar', 'cross-spawn']) {
    assert.equal(req(name + '/package.json').version, policy.overrides[name], name + ' pin mismatch');
  }
  const tdxRoot = join(runtime, 'node_modules/@treasuredata/tdx');
  const tdxManifest = JSON.parse(await readFile(join(tdxRoot, 'package.json'), 'utf8'));
  assert.equal(tdxManifest.version, expectedVersion, 'tdx version mismatch');
  // Resolve from each consumer too: a nested vulnerable copy must not be used.
  const tdxRequire = createRequire(join(tdxRoot, 'package.json'));
  assert.equal(tdxRequire('tar/package.json').version, policy.overrides.tar);
  const mcpRequire = createRequire(tdxRequire.resolve('@modelcontextprotocol/sdk/client/index.js'));
  assert.equal(mcpRequire('cross-spawn/package.json').version, policy.overrides['cross-spawn']);

  const tar = req('tar');
  const sdk = join(tdxRoot, 'dist/sdk/workflow');
  const { executePushWorkflow } = await import(pathToFileURL(join(sdk, 'push-workflow.js')));
  const { pullWorkflow, applyPullResult } = await import(pathToFileURL(join(sdk, 'pull-workflow.js')));
  const source = join(root, 'project');
  await mkdir(source);
  const config = { workflow_project: 'local-only-smoke', workflow_project_id: '1' };
  const configPath = join(source, 'tdx.json');
  await writeFile(configPath, JSON.stringify(config));
  await writeFile(join(source, 'main.dig'), '+smoke:\n  echo>: local-only\n');
  await mkdir(join(source, 'sql'));
  await writeFile(join(source, 'sql/query.sql'), 'select 1\n');
  const archive = join(root, 'captured.tgz');
  const client = new Proxy({
    async uploadProjectArchive(name, revision, archivePath) {
      await copyFile(archivePath, archive);
      return { id: '1', name, revision };
    },
    async downloadProjectArchive(id, outputPath) {
      await copyFile(archive, outputPath);
      return outputPath;
    },
    async getProject() { return { id: '1', name: 'local-only-smoke', revision: 'test' }; },
  }, {
    get(target, prop) {
      if (!(prop in target)) throw new Error('Unexpected mocked API method: ' + String(prop));
      return target[prop];
    },
  });
  const deps = { client, resolveProjectId: async () => ({ id: '1', name: 'local-only-smoke' }) };
  const pushed = await executePushWorkflow(deps, {
    projectName: 'local-only-smoke', projectId: '1', revision: 'test', sourceDir: source,
    changes: [], summary: { new: 2, modified: 0, deleted: 0, unchanged: 0 }, hasChanges: true,
    configResult: { config, configPath, configDir: source },
  });
  assert.equal(pushed.projectId, '1');
  const target = join(root, 'pulled');
  const pulled = await pullWorkflow(deps, '1', { targetDir: target });
  assert.equal(pulled.summary.new, 2);
  await applyPullResult(deps, pulled, { targetDir: target });
  assert.equal(await readFile(join(target, 'sql/query.sql'), 'utf8'), 'select 1\n');
  const entries = [];
  await tar.t({ file: archive, onReadEntry: entry => entries.push(entry.path) });
  assert.ok(entries.includes('main.dig'), 'tar v8 listing did not return the workflow');
  console.log('OK: workflow SDK archive create/compare/extract and tar v8 listing');

  const spawn = req('cross-spawn');
  const spawned = spawn.sync(process.execPath, ['--version'], { env: { HOME: home }, encoding: 'utf8' });
  assert.equal(spawned.status, 0, spawned.stderr);
  assert.equal(spawned.stdout.trim(), process.version);
  console.log('OK: cross-spawn invokes Node without a shell');

  // Block networking in each CLI child, even its optional update check.
  const preload = join(root, 'deny-network.cjs');
  await writeFile(preload, `
const deny = () => { throw new Error('Network disabled by runtime check'); };
for (const [name, keys] of [['http',['request','get']], ['https',['request','get']], ['net',['connect','createConnection']], ['tls',['connect']]]) {
  const m = require('node:' + name); for (const k of keys) m[k] = deny;
}
globalThis.fetch = deny; require('node:module').syncBuiltinESMExports();
`);
  const cli = join(tdxRoot, 'dist/bin.js');
  for (const args of [['--version'], ['--help'], ['wf', '--help'], ['sg', '--help'],
    ['journey', '--help'], ['engage', '--help']]) {
    const child = spawnSync(process.execPath, ['--require', preload, cli, ...args], {
      cwd: root, timeout: 20000, encoding: 'utf8',
      env: { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: dirname(process.execPath),
        TDX_API_KEY: '0/' + 'a'.repeat(40), TDX_SITE: 'us01', NO_COLOR: '1', TERM: 'dumb' },
    });
    assert.ifError(child.error);
    assert.equal(child.status, 0, 'tdx ' + args.join(' ') + ': ' + child.stderr);
    if (args[0] === '--version') assert.ok(child.stdout.includes(expectedVersion));
    assert.ok(child.stdout.trim(), 'CLI output is empty: ' + args.join(' '));
  }
  console.log('OK: CLI version and five help commands, with network disabled');
  console.log(JSON.stringify({ tdx: expectedVersion, tar: policy.overrides.tar,
    crossSpawn: policy.overrides['cross-spawn'], node: process.version, network: 'disabled' }));
} finally {
  if (savedHome === undefined) delete process.env.HOME;
  else process.env.HOME = savedHome;
  await rm(root, { recursive: true, force: true });
}
