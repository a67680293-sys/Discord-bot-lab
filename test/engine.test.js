'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { run, runTests } = require('../lib/engine');
const { DEMO, TESTS } = require('../lib/demo');

test('the built-in demo regression suite passes', async () => {
  const result = await runTests({ 'index.js': DEMO }, TESTS);
  assert.equal(
    result.failed,
    0,
    result.results.filter((item) => !item.pass)
      .map((item) => item.name + ': ' + item.failures.join('; '))
      .join('\n')
  );
  assert.equal(result.passed, TESTS.length);
});

test('empty file maps are rejected before execution', async () => {
  await assert.rejects(
    () => run({ files: {}, actions: [] }),
    /files must be an object/
  );
});

test('more than 100 actions are rejected before execution', async () => {
  await assert.rejects(
    () => run({
      files: { 'index.js': DEMO },
      actions: Array.from({ length: 101 }, () => ({ type: 'message', content: 'hello' }))
    }),
    /at most 100 items/
  );
});

test('empty scenario lists are rejected', async () => {
  await assert.rejects(
    () => runTests({ 'index.js': DEMO }, [], {}),
    /tests must be an array of 1 to 40 items/
  );
});

test('simulated members support permissionsIn and deferred command replies', async () => {
  const code = [
    "const { Client, GatewayIntentBits, PermissionFlagsBits } = require('discord.js');",
    "const client = new Client({ intents: [GatewayIntentBits.Guilds] });",
    "client.once('ready', async () => {",
    "  await client.application.commands.set([{ name: 'permissioncheck', description: 'Check bot channel permissions' }]);",
    "});",
    "client.on('interactionCreate', async (i) => {",
    "  if (!i.isChatInputCommand() || i.commandName !== 'permissioncheck') return;",
    "  await i.deferReply({ ephemeral: true });",
    "  const botMember = i.guild.members.me;",
    "  const hasManageMessages = botMember.permissionsIn(i.channel).has(PermissionFlagsBits.ManageMessages);",
    "  await i.editReply({ content: hasManageMessages ? 'ManageMessages available' : 'Missing ManageMessages' });",
    "});",
    "client.login('SIMULATOR_ONLY');"
  ].join('\n');
  const result = await runTests({ 'index.js': code }, [{
    name: 'deferred channel permission check completes',
    actions: [{ type: 'slash', command: 'permissioncheck', user: 'mod', channel: 'general' }],
    expect: { contains: 'ManageMessages available', ephemeral: true, noErrors: true }
  }], { botPermissions: ['ManageMessages'] });
  assert.equal(
    result.failed,
    0,
    result.results.filter((item) => !item.pass)
      .map((item) => item.name + ': ' + item.failures.join('; '))
      .join('\n')
  );
  assert.equal(result.passed, 1);
});

test('allow-listed fetch fixtures return deterministic API data', async () => {
  const code = `const { Client, GatewayIntentBits } = require('discord.js');
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
client.once('ready', async () => {
  const response = await fetch('https://nekos.best/api/v2/neko');
  const data = await response.json();
  await client.channels.cache.find((c) => c.name === 'general').send(data.results[0].url);
});
client.login('SIMULATOR_ONLY');`;
  const result = await run({ files: { 'index.js': code }, actions: [] });
  assert.equal(result.errors.length, 0, result.errors.map((e) => e.message).join('\n'));
  assert.ok(result.messages.some((m) => String(m.content || '').includes('mock-api.invalid/nekos-best/neko.png')));
});

test('unknown external API hosts are blocked by the simulator', async () => {
  const code = `const { Client, GatewayIntentBits } = require('discord.js');
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
client.once('ready', async () => {
  try { await fetch('https://example.com/anything'); }
  catch (e) { await client.channels.cache.find((c) => c.name === 'general').send(e.message); }
});
client.login('SIMULATOR_ONLY');`;
  const result = await run({ files: { 'index.js': code }, actions: [] });
  assert.equal(result.errors.length, 0, result.errors.map((e) => e.message).join('\n'));
  assert.ok(result.messages.some((m) => String(m.content || '').includes('External network is disabled')));
});

test('public API route rejects arbitrary providers without making a request', async () => {
  const handler = require('../api/public-api');
  const originalFetch = global.fetch;
  global.fetch = async () => { throw new Error('fetch should not be called for invalid providers'); };
  const res = { code: 200, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; return this; }, status(n) { this.code = n; return this; }, json(v) { this.body = v; return this; } };
  try {
    await handler({ method: 'GET', query: { provider: 'http://127.0.0.1' } }, res);
    assert.equal(res.code, 400);
    assert.equal(res.body.ok, false);
  } finally { global.fetch = originalFetch; }
});

test('public API route blocks non-GET methods', async () => {
  const handler = require('../api/public-api');
  const originalFetch = global.fetch;
  global.fetch = async () => { throw new Error('fetch should not be called for POST'); };
  const res = { code: 200, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; return this; }, status(n) { this.code = n; return this; }, json(v) { this.body = v; return this; } };
  try {
    await handler({ method: 'POST', query: { provider: 'nekos-best-neko' } }, res);
    assert.equal(res.code, 405);
    assert.equal(res.body.ok, false);
  } finally { global.fetch = originalFetch; }
});

test('public API route fetches only the fixed allow-listed Neko endpoint', async () => {
  const handler = require('../api/public-api');
  const originalFetch = global.fetch;
  let requested;
  global.fetch = async (url, options) => {
    requested = { url, options };
    return { ok: true, status: 200, headers: { get: (name) => name === 'content-length' ? '20' : 'application/json' }, text: async () => '{"results":[{"url":"mock"}]}' };
  };
  const res = { code: 200, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; return this; }, status(n) { this.code = n; return this; }, json(v) { this.body = v; return this; } };
  try {
    await handler({ method: 'GET', query: { provider: 'nekos-best-neko' } }, res);
    assert.equal(requested.url, 'https://nekos.best/api/v2/neko');
    assert.equal(requested.options.method, 'GET');
    assert.equal(requested.options.redirect, 'manual');
    assert.equal(res.code, 200);
    assert.equal(res.body.mode, 'live');
    assert.deepEqual(res.body.data, { results: [{ url: 'mock' }] });
  } finally { global.fetch = originalFetch; }
});

test('public API route blocks redirects and oversized bodies', async () => {
  const handler = require('../api/public-api');
  const originalFetch = global.fetch;
  const res = { code: 200, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; return this; }, status(n) { this.code = n; return this; }, json(v) { this.body = v; return this; } };
  try {
    global.fetch = async () => ({ ok: false, status: 302, headers: { get: () => null }, text: async () => '' });
    await handler({ method: 'GET', query: { provider: 'nekos-best-neko' } }, res);
    assert.equal(res.code, 502);
    assert.match(res.body.error, /redirect/i);
    res.code = 200; res.body = null;
    global.fetch = async () => ({ ok: true, status: 200, headers: { get: () => '600000' }, text: async () => { throw new Error('should not read oversized body'); } });
    await handler({ method: 'GET', query: { provider: 'nekos-best-neko' } }, res);
    assert.equal(res.code, 502);
    assert.match(res.body.error, /500 KB/i);
  } finally { global.fetch = originalFetch; }
});

test('public API route rejects non-JSON upstream responses', async () => {
  const handler = require('../api/public-api');
  const originalFetch = global.fetch;
  global.fetch = async () => ({ ok: true, status: 200, headers: { get: () => '2' }, text: async () => 'no' });
  const res = { code: 200, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; return this; }, status(n) { this.code = n; return this; }, json(v) { this.body = v; return this; } };
  try {
    await handler({ method: 'GET', query: { provider: 'nekos-best-neko' } }, res);
    assert.equal(res.code, 502);
    assert.match(res.body.error, /valid JSON/i);
  } finally { global.fetch = originalFetch; }
});


test('CommonJS require.resolve and cache eviction work for modular bot files', async () => {
  const code = \`const { Client, GatewayIntentBits } = require('discord.js');
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
client.once('ready', async () => {
  const file = require.resolve('./commands/ping.js');
  const first = require('./commands/ping.js');
  delete require.cache[file];
  const evicted = !require.cache[file];
  const second = require('./commands/ping.js');
  await client.channels.cache.find((c) => c.name === 'general')
    .send([file, first.value, evicted, second.value].join('|'));
});
client.login('SIMULATOR_ONLY');\`;
  const result = await run({
    files: {
      'index.js': code,
      'commands/ping.js': "globalThis.loadCounter = (globalThis.loadCounter || 0) + 1; module.exports = { value: globalThis.loadCounter };"
    },
    actions: []
  });
  assert.equal(result.errors.length, 0, result.errors.map((e) => e.message).join('\\n'));
  assert.ok(result.messages.some((m) => m.content === 'commands/ping.js|1|true|2'));
});

test('virtual filesystem supports sync and promise-based atomic writes', async () => {
  const code = \`const { Client, GatewayIntentBits } = require('discord.js');
const fsSync = require('fs');
const fs = require('fs').promises;
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
client.once('ready', async () => {
  const fd = fsSync.openSync('tmp.json', 'w');
  fsSync.writeFileSync(fd, 'sync');
  fsSync.fsyncSync(fd);
  fsSync.closeSync(fd);
  fsSync.renameSync('tmp.json', 'state.json');
  const handle = await fs.open('state.json', 'a');
  await handle.writeFile('+async');
  await handle.sync();
  await handle.close();
  const value = await fs.readFile('state.json', 'utf8');
  await fs.writeFile('extra.json', 'saved');
  const exists = fsSync.existsSync('extra.json');
  await fs.unlink('extra.json');
  await client.channels.cache.find((c) => c.name === 'general')
    .send(value + '|exists=' + exists);
});
client.login('SIMULATOR_ONLY');\`;
  const result = await run({ files: { 'index.js': code }, actions: [] });
  assert.equal(result.errors.length, 0, result.errors.map((e) => e.message).join('\\n'));
  assert.ok(result.messages.some((m) => m.content === 'sync+async|exists=true'));
});

test('offline dependency adapters are explicit and never require live network access', async () => {
  const code = \`const { Client, GatewayIntentBits, AttachmentBuilder, InteractionType, AuditLogEvent } = require('discord.js');
const crypto = require('crypto');
const express = require('express');
const canvas = require('@napi-rs/canvas');
const Groq = require('groq-sdk');
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
client.once('ready', async () => {
  const app = express();
  app.use(express.json());
  app.post('/health', () => {});
  app.listen(8080);
  canvas.createCanvas(16, 16).getContext('2d').fillRect(0, 0, 4, 4);
  const attachment = new AttachmentBuilder(new Uint8Array(0), { name: 'simulated.png' });
  let aiBlocked = false;
  try { await new Groq().chat.completions.create({}); }
  catch (error) { aiBlocked = /disabled/i.test(error.message); }
  const same = crypto.timingSafeEqual([1, 2], [1, 2]);
  await client.channels.cache.find((c) => c.name === 'general').send([
    'same=' + same,
    'modal=' + InteractionType.ModalSubmit,
    'delete=' + AuditLogEvent.MessageDelete,
    'attachment=' + attachment.toJSON().name,
    'aiBlocked=' + aiBlocked
  ].join('|'));
});
client.login('SIMULATOR_ONLY');\`;
  const result = await run({ files: { 'index.js': code }, actions: [] });
  assert.equal(result.errors.length, 0, result.errors.map((e) => e.message).join('\\n'));
  assert.ok(result.messages.some((m) => m.content === 'same=true|modal=5|delete=72|attachment=simulated.png|aiBlocked=true'));
  assert.ok(result.warnings.some((w) => /Express routes are registered only/.test(w)));
  assert.ok(result.warnings.some((w) => /Canvas calls are no-ops/.test(w)));
  assert.ok(result.warnings.some((w) => /Groq SDK requests are blocked/.test(w)));
});
