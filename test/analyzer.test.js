'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeProject, buildProjectContext, validateFiles } = require('../lib/analyzer');

test('indexes files, local imports, events, command registrations, symbols and tests', () => {
  const result = analyzeProject({
    'index.js': "const util = require('./util');\nfunction start() {}\nclient.once('ready', () => {});\nclient.application.commands.set([{ name: 'ping', description: 'Ping' }]);",
    'util.js': 'module.exports = function util() {};',
    'test/bot.test.js': "test('ping responds', () => {});",
    'package.json': '{"name":"sample-bot","dependencies":{"discord.js":"14.x"}}'
  });
  assert.equal(result.summary.files, 4);
  assert.equal(result.summary.resolvedLocalImports, 1);
  assert.equal(result.events.some((x) => x.event === 'ready'), true);
  assert.equal(result.commands.some((x) => x.name === 'ping'), true);
  assert.equal(result.tests.some((x) => x.name === 'ping responds'), true);
  assert.equal(result.symbols.some((x) => x.name === 'start'), true);
});

test('reports unresolved imports and duplicate command registrations', () => {
  const result = analyzeProject({
    'index.js': "const a = require('./missing');\nclient.application.commands.set([{name:'ping',description:'x'},{name:'ping',description:'y'}]);"
  });
  assert.equal(result.findings.some((x) => x.code === 'unresolved-relative-import'), true);
  assert.equal(result.findings.some((x) => x.code === 'duplicate-command-name'), true);
});

test('context pack omits credential-named files and redacts sensitive lines', () => {
  const context = buildProjectContext({
    'index.js': "const DISCORD_TOKEN = 'highly-secret-test-value';\nfunction main() {}",
    '.env': 'DISCORD_TOKEN=another-secret-value',
    'package.json': '{"name":"safe"}'
  }, { maxChars: 1200 });
  assert.equal(context.excludedSensitiveFiles.includes('.env'), true);
  assert.equal(context.context.includes('another-secret-value'), false);
  assert.equal(context.context.includes('highly-secret-test-value'), false);
  assert.ok(context.context.length <= 1200);
});

test('rejects unsafe paths, non-string contents, and excessively many files', () => {
  assert.throws(() => validateFiles({ '../escape.js': 'bad' }), /Unsafe|invalid file path/i);
  assert.throws(() => validateFiles({ '/absolute.js': 'bad' }), /Unsafe|invalid file path/i);
  assert.throws(() => validateFiles({ 'index.js': 123 }), /must be a string/i);
  const many = Object.fromEntries(Array.from({ length: 201 }, (_, i) => ['f' + i + '.js', '']));
  assert.throws(() => validateFiles(many), /Too many files/i);
});

test('analysis findings do not include full source or credential values', () => {
  const secret = 'private-value-must-never-appear';
  const result = analyzeProject({ 'index.js': "const API_KEY = '" + secret + "';" });
  assert.equal(JSON.stringify(result).includes(secret), false);
  assert.equal(result.findings.some((x) => x.code === 'ready-handler-not-detected'), true);
});
