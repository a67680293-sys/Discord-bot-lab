'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/mcp');
const { DEMO } = require('../lib/demo');

async function request(body, method = 'POST') {
  const response = {
    statusCode: 200, headers: {}, body: undefined, ended: false,
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    end() { this.ended = true; return this; }
  };
  await handler({ method, body }, response);
  return response;
}


test('MCP tool list exposes command inspection and dependency navigation tools', async () => {
  const res = await request({ jsonrpc: '2.0', id: 70, method: 'tools/list' });
  const names = res.body.result.tools.map((t) => t.name);
  for (const name of ['inspect_command', 'trace_command_execution', 'find_related_files', 'get_dependency_graph']) {
    assert.ok(names.includes(name), 'missing MCP tool ' + name);
  }
});

test('inspect_command returns exact file and line evidence for a slash command', async () => {
  const files = { 'index.js': "const { SlashCommandBuilder } = require('discord.js');\nconst ping = new SlashCommandBuilder().setName('ping').setDescription('Check the bot');\nclient.on('interactionCreate', i => { if (i.commandName === 'ping') i.reply('Pong'); });" };
  const res = await request({ jsonrpc: '2.0', id: 71, method: 'tools/call', params: { name: 'inspect_command', arguments: { files, command: 'ping' } } });
  assert.equal(res.statusCode, 200);
  const data = res.body.result.structuredContent;
  assert.equal(data.command, 'ping');
  assert.ok(data.matches.some((m) => m.file === 'index.js' && m.line === 2 && m.kind === 'possible-registration'));
  assert.ok(data.matches.some((m) => m.line === 3 && m.kind === 'possible-handler'));
});

test('dependency graph reports resolved and unresolved imports separately', async () => {
  const files = { 'index.js': "require('./commands/ping');\nrequire('./missing');", 'commands/ping.js': "module.exports = {};" };
  const res = await request({ jsonrpc: '2.0', id: 72, method: 'tools/call', params: { name: 'get_dependency_graph', arguments: { files } } });
  const graph = res.body.result.structuredContent;
  assert.equal(graph.summary.files, 2);
  assert.equal(graph.summary.imports, 2);
  assert.equal(graph.summary.resolved, 1);
  assert.equal(graph.summary.unresolved, 1);
});

test('MCP tools/list exposes project analysis, context, audit and benchmark tools', async () => {
  const res = await request({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  const names = res.body.result.tools.map((t) => t.name);
  for (const name of ['analyze_bot_project', 'build_project_context', 'audit_bot_project', 'benchmark_bot']) {
    assert.equal(names.includes(name), true, 'missing MCP tool ' + name);
  }
});

test('analyze_bot_project returns structured static-analysis evidence', async () => {
  const res = await request({
    jsonrpc: '2.0', id: 2, method: 'tools/call',
    params: { name: 'analyze_bot_project', arguments: { files: { 'index.js': "client.once('ready', () => {}); function main() {}" } } }
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.result.structuredContent.reportType, 'bot-lab-project-analysis');
  assert.equal(res.body.result.structuredContent.summary.files, 1);
});

test('build_project_context does not return a credential literal', async () => {
  const res = await request({
    jsonrpc: '2.0', id: 3, method: 'tools/call',
    params: { name: 'build_project_context', arguments: { files: { 'index.js': "const API_KEY = 'private-value-must-never-appear'; function main() {}" }, query: 'main' } }
  });
  assert.equal(res.body.result.structuredContent.reportType, 'bot-lab-ai-context');
  assert.equal(res.body.result.content[0].text.includes('private-value-must-never-appear'), false);
});

test('MCP endpoint rejects oversized request bodies and too-large batches', async () => {
  const tooBig = await request({ jsonrpc: '2.0', id: 4, method: 'ping', payload: 'x'.repeat(361000) });
  assert.equal(tooBig.statusCode, 413);
  const tooMany = await request([1,2,3,4].map((id) => ({ jsonrpc: '2.0', id, method: 'ping' })));
  assert.equal(tooMany.statusCode, 400);
});

test('MCP endpoint rejects non-POST requests with the documented status', async () => {
  const res = await request(null, 'GET');
  assert.equal(res.statusCode, 405);
});

test('audit_bot_project does not pass a workspace with startup syntax errors', async () => {
  const res = await request({
    jsonrpc: '2.0', id: 5, method: 'tools/call',
    params: { name: 'audit_bot_project', arguments: { files: { 'index.js': 'function (' } } }
  });
  const audit = res.body.result.structuredContent;
  assert.equal(audit.status, 'issues-found');
  assert.equal(audit.checks.startupClean, false);
  assert.equal(audit.startup.errors.length > 0, true);
});

test('compare_bot_runs identifies which state category changed', async () => {
  const after = DEMO.replace('Pong! ', 'Ping text changed ');
  const res = await request({
    jsonrpc: '2.0', id: 6, method: 'tools/call',
    params: { name: 'compare_bot_runs', arguments: {
      beforeFiles: { 'index.js': DEMO },
      afterFiles: { 'index.js': after },
      actions: [{ type: 'slash', command: 'ping' }]
    } }
  });
  const comparison = res.body.result.structuredContent;
  assert.equal(comparison.changed.some((x) => x.startsWith('messages:')), true);
  assert.equal(comparison.diffs.some((x) => x.category === 'messages'), true);
});
