// Stateless MCP server (streamable HTTP, JSON responses).
const fs = require('fs');
const path = require('path');
const { run, runTests, textOf } = require('../lib/engine');
const { screenshot } = require('../lib/screenshot');
const { DEMO, TESTS } = require('../lib/demo');
const { analyzeProject, buildProjectContext } = require('../lib/analyzer');

const UI_URI = 'ui://bot-lab/view-v2.html';
const LOOP = `Workflow: 1) call get_lab_guide; 2) call analyze_bot_project to map source and likely relationships; 3) call build_project_context with a focused query for redacted relevant source; 4) call validate_bot_files before editing; 5) reproduce the bug with a minimal action; 6) run_tests and read every failure; 7) compare old/new code with compare_bot_runs and inspect field-level differences; 8) use screenshot_bot for visual evidence; 9) rerun all tests after each fix; 10) use audit_bot_project to combine static/startup/test evidence and benchmark_bot only for bounded simulator timing. After 8 rounds on one issue, stop and explain the blocker. Never weaken tests or claim mock passes prove real Discord behavior. Never request real tokens or private credentials.`;
const GUIDE = `Discord Bot Lab runs discord.js v14 style bots in a sandbox with a fake server. Nothing touches real Discord.
files: {"index.js": "..."} plus optional other .js/.json files. Call client.login(). Only discord.js, path, fs (virtual), events, dotenv, plus deterministic offline adapters for crypto (timingSafeEqual only), express (route registration only), @napi-rs/canvas (placeholder image bytes), and groq-sdk (live requests blocked). These adapters never open sockets or perform live AI calls. Other npm packages remain unsupported; keep state in memory. fetch() supports deterministic offline GET fixtures for nekos.best, waifu.pics, and Jikan only; all other hosts/methods are blocked.
Members: owner, admin (Administrator), mod (Moderator), alice and bob (Member). Channels: general, bot-commands, moderation-log. Register slash commands in the ready event.
actions (run in order, "user" defaults to alice, "channel" to general):
{"type":"message","content":"!hi"} {"type":"slash","command":"purge","options":{"count":2},"subcommand":"x"} {"type":"autocomplete","command":"c","options":{"q":"a"},"focused":"q"}
{"type":"click","customId":"open"} {"type":"select","customId":"pick","values":["a"]} {"type":"modal","fields":{"issue":"text"}} {"type":"react","emoji":"👍"} {"type":"join","user":"carol"} {"type":"leave","user":"bob"} {"type":"wait","ms":60000}
tests: [{"name":"..","actions":[..],"expect":{"contains":"..","notContains":"..","ephemeral":true,"hasComponent":"id","modal":"id","event":"Banned bob","noReply":true,"error":"3000ms","noErrors":true}}] - expect checks what the LAST action produced.
settings (optional): {"botName":"..","channels":["tickets"],"roles":["VIP"],"botPermissions":["ManageMessages"],"env":{"PREFIX":"?"}}
Not simulated: voice, Python, databases, webhooks, real rate limits, permission overwrites, live external API traffic. API fetch fixtures are deterministic and never make network requests.
ChatGPT tools: analyze_bot_project builds a heuristic file/symbol/import/event/command/test map without executing source; build_project_context creates a bounded query-ranked context pack with credential-named files excluded and sensitive lines redacted; validate_bot_files checks startup with no actions; audit_bot_project combines static analysis, isolated startup, and optional scenario tests; compare_bot_runs returns before/after state and field-level change summaries; benchmark_bot measures bounded full simulator runs, including VM overhead. The UI includes a Repository Brain audit/context panel, filterable multi-file explorer, editor undo/redo, local checkpoints, workspace import/export, file upload, fixed-endpoint live public API checks, and a full report. Findings are heuristic, and no tool connects to real Discord.
${LOOP}
Example bot:
${DEMO}
Example tests: ${JSON.stringify(TESTS.slice(0, 3))}`;

const files = { type: 'object', description: 'Map of file path to source code, e.g. {"index.js": "..."}', additionalProperties: { type: 'string' } };
const actions = { type: 'array', description: 'Simulated user actions, see get_lab_guide', items: { type: 'object' } };
const settings = { type: 'object' };
const schema = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const tools = [
  { name: 'get_lab_guide', title: 'Read the lab guide', description: 'Call this first. Explains supported discord.js features, action and test formats, and the test-fix loop.', inputSchema: schema({}) },
  { name: 'run_bot', title: 'Run bot', description: 'Run Discord bot code against simulated users and return the replies, errors and console logs.', inputSchema: schema({ files, actions, settings }, ['files']) },
  { name: 'run_tests', title: 'Run bot tests', description: 'Run a list of test scenarios against the bot code and report pass or fail with reasons.', inputSchema: schema({ files, tests: { type: 'array', items: { type: 'object' } }, settings }, ['files', 'tests']) },
  { name: 'validate_bot_files', title: 'Validate bot workspace', description: 'Boot the bot with no user actions to catch syntax, startup, command-registration, and runtime errors before editing further.', inputSchema: schema({ files, settings }, ['files']) },
  { name: 'compare_bot_runs', title: 'Compare before and after', description: 'Run two versions of a bot against the same simulated actions and return structured output/state differences.', inputSchema: schema({ beforeFiles: files, afterFiles: files, actions, settings }, ['beforeFiles', 'afterFiles']) },
  { name: 'analyze_bot_project', title: 'Analyze bot project', description: 'Build a static repository map of files, symbols, local imports, event handlers, likely command registrations, detected tests, and prioritized heuristic findings. Does not execute the project.', inputSchema: schema({ files }, ['files']) },
  { name: 'build_project_context', title: 'Build relevant AI context', description: 'Create a compact context pack ranked for a debugging or feature query. Excludes credential-named files and redacts sensitive assignment lines.', inputSchema: schema({ files, query: { type: 'string' }, maxChars: { type: 'integer', minimum: 800, maximum: 20000 }, paths: { type: 'array', items: { type: 'string' } } }, ['files']) },

  { name: 'inspect_command', title: 'Inspect command source', description: 'Find likely registration and source references for a command name. Results are heuristic and include file/line evidence.', inputSchema: schema({ files, command: { type: 'string', minLength: 1, maxLength: 80 } }, ['files', 'command']) },
  { name: 'trace_command_execution', title: 'Trace command flow', description: 'Build a static, evidence-linked trace from command mentions through likely handlers, imports and tests. Does not execute a live Discord command.', inputSchema: schema({ files, command: { type: 'string', minLength: 1, maxLength: 80 } }, ['files', 'command']) },
  { name: 'find_related_files', title: 'Find related files', description: 'Rank source files for a feature or bug query and return a redacted context pack with exact file paths.', inputSchema: schema({ files, query: { type: 'string', maxLength: 500 }, maxChars: { type: 'integer', minimum: 800, maximum: 20000 }, paths: { type: 'array', items: { type: 'string' } } }, ['files', 'query']) },
  { name: 'get_dependency_graph', title: 'Get dependency graph', description: 'Return resolved and unresolved local import edges from static repository analysis.', inputSchema: schema({ files }, ['files']) },
  { name: 'audit_bot_project', title: 'Audit project and validate startup', description: 'Run static analysis plus an isolated startup simulation; optionally replay supplied regression tests. Clearly separates heuristic findings from runtime/test evidence.', inputSchema: schema({ files, settings, tests: { type: 'array', items: { type: 'object' } } }, ['files']) },
  { name: 'benchmark_bot', title: 'Benchmark simulated runs', description: 'Measure full simulator wall-clock duration over a small bounded number of repeated runs. Includes VM/startup overhead; not a real-Discord latency benchmark.', inputSchema: schema({ files, actions, settings, iterations: { type: 'integer', minimum: 1, maximum: 5 } }, ['files']) },
  { name: 'screenshot_bot', title: 'Screenshot the chat', description: 'Run the actions and return a PNG picture of the chat so you can check how the replies look.', inputSchema: schema({ files, actions, settings, channel: { type: 'string' }, width: { type: 'integer', minimum: 360, maximum: 1000 } }, ['files']) },
  { name: 'open_bot_lab', title: 'Open Bot Lab', description: 'Show the interactive Discord-style simulator to the user with this bot and these actions.', inputSchema: schema({ files, actions, settings }, ['files']), _meta: { ui: { resourceUri: UI_URI }, 'openai/outputTemplate': UI_URI } },
].map((t) => ({ annotations: readOnly, ...t }));

function transcript(r) {
  const lines = r.messages.map((m) => `[#${m.channel}] ${m.author}${m.bot ? ' (app)' : ''}${m.ephemeral ? ` (only ${m.visibleTo})` : ''}${m.deleted ? ' (deleted)' : ''}: ${textOf(m).replace(/\n/g, ' / ')}`);
  return [
    r.errors.length ? `ERRORS:\n${r.errors.map((e) => `- action ${e.actionIndex}: ${e.message}`).join('\n')}` : 'No errors.',
    `CHAT:\n${lines.join('\n') || '(empty)'}`,
    r.modal ? `OPEN MODAL: ${r.modal.customId} (${r.modal.inputs.map((i) => i.custom_id).join(', ')})` : '',
    r.events.length ? `EVENTS: ${r.events.map((e) => e.text).join('; ')}` : '',
    r.logs.length ? `LOGS:\n${r.logs.slice(-20).map((l) => l.text).join('\n')}` : '',
    r.warnings.length ? `WARNINGS: ${r.warnings.join('; ')}` : '',
    `COMMANDS: ${r.commands.map((c) => '/' + c.name).join(' ') || 'none'}`,
  ].filter(Boolean).join('\n').slice(0, 20000);
}
const say = (text, structuredContent) => ({ content: [{ type: 'text', text }], ...(structuredContent ? { structuredContent } : {}) });

async function callTool(name, a = {}) {
  if (name === 'get_lab_guide') return say(GUIDE);
  if (name === 'run_bot' || name === 'open_bot_lab') { const r = await run(a); return say(transcript(r), r); }
  if (name === 'run_tests') {
    const r = await runTests(a.files, a.tests, a.settings);
    return say(`${r.passed} passed, ${r.failed} failed\n` + r.results.map((t) => `${t.pass ? 'PASS' : 'FAIL'} ${t.name}${t.failures.map((f) => '\n   ' + f).join('')}`).join('\n'), r);
  }
  if (name === 'validate_bot_files') {
    const r = await run({ files: a.files, actions: [], settings: a.settings });
    return say('Workspace validation\n' + transcript(r), { ...r, validation: { clean: !!r.ok && !(r.errors || []).length, errorCount: (r.errors || []).length, warningCount: (r.warnings || []).length } });
  }
  if (name === 'compare_bot_runs') {
    const actions = Array.isArray(a.actions) ? a.actions : [];
    const beforeRun = await run({ files: a.beforeFiles, actions, settings: a.settings });
    const afterRun = await run({ files: a.afterFiles, actions, settings: a.settings });
    const summarize = (r) => ({
      ok: r.ok,
      messages: r.messages.filter((m) => !m.deleted).map((m) => ({
        id: m.id, channel: m.channel, author: m.author, bot: m.bot,
        ephemeral: m.ephemeral, visibleTo: m.visibleTo, content: textOf(m),
        embeds: m.embeds || [], components: m.components || [], reactions: m.reactions || []
      })),
      channels: r.channels, roles: r.roles, members: r.members, commands: r.commands,
      errors: r.errors, warnings: r.warnings, logs: r.logs, events: r.events
    });
    const before = summarize(beforeRun), after = summarize(afterRun);
    const categories = ['messages', 'channels', 'roles', 'members', 'commands', 'errors', 'warnings', 'logs', 'events'];
    const diffs = [];
    for (const category of categories) {
      if (JSON.stringify(before[category]) === JSON.stringify(after[category])) continue;
      const a = before[category], b = after[category];
      const preview = (value) => Array.isArray(value) ? value.slice(0, 3).map((item) => {
        if (item && typeof item === 'object') return category === 'messages'
          ? { id: item.id, channel: item.channel, author: item.author, bot: item.bot, content: item.content, ephemeral: item.ephemeral }
          : category === 'errors' ? { actionIndex: item.actionIndex, message: item.message }
          : JSON.stringify(item).slice(0, 240);
        return String(item).slice(0, 240);
      }) : value;
      diffs.push({ category, beforeCount: Array.isArray(a) ? a.length : null, afterCount: Array.isArray(b) ? b.length : null, beforePreview: preview(a), afterPreview: preview(b) });
    }
    const changed = diffs.map((d) => d.category + ': ' + String(d.beforeCount) + ' -> ' + String(d.afterCount) + ' items differ');
    return say('BEFORE\n' + transcript(beforeRun) + '\n\nAFTER\n' + transcript(afterRun) + '\n\nDIFF\n' + (changed.join('\n') || 'No differences detected.'), { before, after, changed, diffs });
  }
  if (name === 'analyze_bot_project') {
    const result = analyzeProject(a.files);
    return say('Static project analysis: ' + result.summary.files + ' files, ' + result.summary.symbols + ' symbols, ' + result.findings.length + ' heuristic findings. Review high-severity findings; static checks cannot prove correctness.', result);
  }
  if (name === 'build_project_context') {
    const result = buildProjectContext(a.files, { query: a.query, maxChars: a.maxChars, paths: a.paths });
    return say(result.context, result);
  }

  if (name === 'inspect_command') {
    const query = String(a.command || '').trim().replace(/^\/+/, '').toLowerCase();
    if (!query) throw new Error('command must not be empty');
    const analysis = analyzeProject(a.files);
    const matches = [];
    for (const [file, source] of Object.entries(a.files)) {
      const lines = source.split('\n');
      lines.forEach((line, i) => {
        if (new RegExp('(^|[^a-z0-9_-])' + query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z0-9_-]|$)', 'i').test(line)) {
          if (matches.length < 80) matches.push({ file, line: i + 1, text: line.trim().slice(0, 300), kind: /setName|name\s*:/.test(line) ? 'possible-registration' : /interactionCreate|execute\s*\(|commandName/.test(line) ? 'possible-handler' : /test|spec/i.test(file) ? 'possible-test' : 'reference' });
        }
      });
    }
    const related = analysis.imports.filter((edge) => matches.some((m) => m.file === edge.from || m.file === edge.resolved));
    const result = { reportType: 'bot-lab-command-inspection', command: query, matches, relatedImports: related, likelyRegistrationCount: matches.filter((m) => m.kind === 'possible-registration').length, evidenceMode: 'static-text-and-import analysis', limitations: ['Text matches can be unrelated to runtime behavior.', 'Dynamic registration and computed command names may be missed.'] };
    return say('Command /' + query + ': ' + matches.length + ' source references across ' + new Set(matches.map((m) => m.file)).size + ' files. These are static references, not a live execution trace.', result);
  }
  if (name === 'trace_command_execution') {
    const query = String(a.command || '').trim().replace(/^\/+/, '').toLowerCase();
    if (!query) throw new Error('command must not be empty');
    const analysis = analyzeProject(a.files);
    const references = [];
    for (const [file, source] of Object.entries(a.files)) source.split('\n').forEach((line, i) => {
      if (line.toLowerCase().includes(query) && references.length < 100) references.push({ file, line: i + 1, text: line.trim().slice(0, 260), eventLike: /interactionCreate|messageCreate|ready|execute\s*\(/i.test(line) });
    });
    const touched = new Set(references.map((r) => r.file));
    const edges = analysis.imports.filter((edge) => touched.has(edge.from) || touched.has(edge.resolved));
    const result = { reportType: 'bot-lab-static-command-trace', command: query, steps: [{ step: 1, label: 'Registration and references', evidence: references.filter((r) => /setName|name\s*:|commands\.set|commandName/i.test(r.text)) }, { step: 2, label: 'Likely handlers', evidence: references.filter((r) => r.eventLike) }, { step: 3, label: 'Related local imports', evidence: edges }, { step: 4, label: 'Test references', evidence: references.filter((r) => /test|spec/i.test(r.file)) }], relatedFiles: [...touched].sort(), certainty: 'heuristic', assurance: 'No runtime call graph is available; verify each referenced file before editing.' };
    return say('Static trace for /' + query + ': ' + references.length + ' text references in ' + touched.size + ' files. Inspect the evidence before treating it as an execution path.', result);
  }
  if (name === 'find_related_files') {
    const result = buildProjectContext(a.files, { query: a.query, maxChars: a.maxChars, paths: a.paths });
    return say('Related context: ' + result.selectedFiles.length + ' files selected for query "' + String(a.query || '').slice(0, 120) + '".', result);
  }
  if (name === 'get_dependency_graph') {
    const analysis = analyzeProject(a.files);
    const nodes = analysis.files.map((f) => ({ id: f.path, lines: f.lines, symbols: f.symbolCount }));
    const edges = analysis.imports.map((edge) => ({ from: edge.from, specifier: edge.specifier, to: edge.resolved, line: edge.line, resolved: !!edge.resolved }));
    const result = { reportType: 'bot-lab-dependency-graph', nodes, edges, summary: { files: nodes.length, imports: edges.length, resolved: edges.filter((e) => e.resolved).length, unresolved: edges.filter((e) => !e.resolved).length }, limitations: ['Only relative imports are graphed; package dependency and dynamic import edges may be absent.'] };
    return say('Dependency graph: ' + nodes.length + ' files, ' + edges.length + ' relative imports, ' + result.summary.unresolved + ' unresolved.', result);
  }
  if (name === 'audit_bot_project') {
    const analysis = analyzeProject(a.files);
    const runResult = await run({ files: a.files, actions: [], settings: a.settings });
    let tests = null;
    if (Array.isArray(a.tests) && a.tests.length) tests = await runTests(a.files, a.tests, a.settings);
    const startupClean = !!runResult.ok && !(runResult.errors || []).length;
    const testsClean = !tests || tests.failed === 0;
    const highSeverityFindings = analysis.findings.filter((f) => f.severity === 'critical' || f.severity === 'high');
    const result = {
      reportType: 'bot-lab-audit',
      status: startupClean && testsClean && highSeverityFindings.length === 0 ? 'passed-simulation-checks' : 'issues-found',
      checks: { startupClean, testsClean, highSeverityFindingCount: highSeverityFindings.length },
      highSeverityFindings,
      staticAnalysis: analysis,
      startup: { ok: startupClean, errors: runResult.errors, warnings: runResult.warnings, commands: runResult.commands },
      tests,
      assurance: 'This is static analysis and isolated simulation only. It is not proof of real Discord or external integration compatibility.'
    };
    return say('Audit result: ' + result.status + '; static findings: ' + analysis.findings.length + '; startup errors: ' + runResult.errors.length + '; ' + (tests ? tests.passed + ' passed, ' + tests.failed + ' failed tests.' : 'No custom tests supplied.'), result);
  }
  if (name === 'benchmark_bot') {
    const actions = Array.isArray(a.actions) ? a.actions : [];
    if (actions.length > 50) throw new Error('Benchmark actions are limited to 50 per run.');
    const iterations = Math.max(1, Math.min(5, Number.isInteger(a.iterations) ? a.iterations : 3));
    const samples = [];
    for (let i = 0; i < iterations; i++) {
      const started = Date.now();
      const output = await run({ files: a.files, actions, settings: a.settings });
      samples.push({ iteration: i + 1, durationMs: Date.now() - started, ok: !!output.ok, errors: output.errors.length });
    }
    const sorted = samples.map((x) => x.durationMs).sort((x, y) => x - y);
    const median = sorted[Math.floor((sorted.length - 1) / 2)];
    const p95 = sorted[Math.max(0, Math.ceil(sorted.length * 0.95) - 1)];
    const result = {
      reportType: 'bot-lab-simulator-benchmark',
      iterations,
      actionCount: actions.length,
      samples,
      summary: { minMs: sorted[0], medianMs: median, meanMs: Math.round(sorted.reduce((n, x) => n + x, 0) / sorted.length), p95Ms: p95, maxMs: sorted[sorted.length - 1] },
      measurement: 'Observed wall-clock time for each complete QuickJS simulator run, including VM setup and rendering/state processing. This is not real-Discord latency.',
      allRunsOk: samples.every((x) => x.ok && x.errors === 0)
    };
    return say('Simulator benchmark: ' + iterations + ' runs; median ' + median + ' ms; all runs clean: ' + result.allRunsOk + '. This includes simulator overhead.', result);
  }
  if (name === 'screenshot_bot') {
    const r = await run(a);
    const png = await screenshot(r, { width: a.width, channel: a.channel });
    return { content: [{ type: 'image', data: png.toString('base64'), mimeType: 'image/png' }, { type: 'text', text: 'Approximate rendering (emoji show as □). If you cannot see the image, say so and use this transcript:\n' + transcript(r) }] };
  }
  throw Object.assign(new Error('Unknown tool: ' + name), { code: -32602 });
}

const uiHtml = () => fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');

async function handle(msg) {
  const p = msg.params || {};
  switch (msg.method) {
    case 'initialize':
      return { protocolVersion: p.protocolVersion || '2025-06-18', capabilities: { tools: {}, resources: {} }, serverInfo: { name: 'discord-bot-lab', version: '2.0.0' }, instructions: 'Test Discord bot code in a simulator. Call get_lab_guide first. ' + LOOP };
    case 'ping': return {};
    case 'tools/list': return { tools };
    case 'tools/call':
      try { return await callTool(p.name, p.arguments); }
      catch (e) { if (e.code) throw e; return { isError: true, content: [{ type: 'text', text: e.message }] }; }
    case 'resources/list': return { resources: [{ uri: UI_URI, name: 'Bot Lab', mimeType: 'text/html;profile=mcp-app' }] };
    case 'resources/templates/list': return { resourceTemplates: [] };
    case 'resources/read':
      if (p.uri !== UI_URI) throw Object.assign(new Error('Unknown resource'), { code: -32002 });
      return { contents: [{ uri: UI_URI, mimeType: 'text/html;profile=mcp-app', text: uiHtml(), _meta: { ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains: [] } } } }] };
    default: throw Object.assign(new Error('Method not found'), { code: -32601 });
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'This is an MCP endpoint. Send JSON-RPC with POST.' });
  let body;
  try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch (_) { body = null; }
  if (!body || typeof body !== 'object') return res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
  let bodySize;
  try { bodySize = Buffer.byteLength(JSON.stringify(body)); } catch (_) { return res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request body' } }); }
  if (bodySize > 360000) return res.status(413).json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request is too large (360 KB maximum).' } });
  const batch = Array.isArray(body);
  if (batch && body.length > 3) return res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Batches are limited to 3 messages per request.' } });
  const out = [];
  for (const msg of (batch ? body : [body]).slice(0, 10)) {
    if (!msg || msg.id === undefined || !msg.method) continue; // notifications need no reply
    try { out.push({ jsonrpc: '2.0', id: msg.id, result: await handle(msg) }); }
    catch (e) { out.push({ jsonrpc: '2.0', id: msg.id, error: { code: e.code || -32603, message: e.message } }); }
  }
  if (!out.length) return res.status(202).end();
  res.status(200).json(batch ? out : out[0]);
};
