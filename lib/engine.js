const fs = require('fs');
const path = require('path');
const { newQuickJSWASMModuleFromVariant, shouldInterruptAfterDeadline } = require('quickjs-emscripten-core');
const variant = require('@jitl/quickjs-singlefile-cjs-release-sync');

const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const FAKE = read('fake-env.js');
const RUNTIME = read('runtime.js');
let modulePromise;
const getModule = () => (modulePromise ||= newQuickJSWASMModuleFromVariant(variant.default || variant));

function validate({ files, actions = [] }) {
  if (!files || typeof files !== 'object' || Array.isArray(files) || !Object.keys(files).length) throw new Error('files must be an object like {"index.js": "code"}');
  const entries = Object.entries(files);
  if (entries.length > 200) throw new Error('Too many files (maximum 200).');
  let totalBytes = 0;
  for (const [name, source] of entries) {
    if (typeof name !== 'string' || !name || name.length > 180 || name.startsWith('/') || name.includes(String.fromCharCode(92)) || name.includes(String.fromCharCode(0))) throw new Error('Unsafe or invalid file path: ' + String(name).slice(0, 80));
    if (name.split('/').some((part) => !part || part === '.' || part === '..')) throw new Error('Unsafe or invalid file path: ' + name);
    if (typeof source !== 'string') throw new Error('File contents must be strings: ' + name);
    totalBytes += Buffer.byteLength(name) + Buffer.byteLength(source);
    if (totalBytes > 300000) throw new Error('files are too large (300 KB maximum)');
  }
  if (!Array.isArray(actions) || actions.length > 100) throw new Error('actions must be an array of at most 100 items');
}

// Runs untrusted bot code in an isolated QuickJS VM: no network, no real files, memory and time limits.
async function run(input) {
  validate(input);
  const QuickJS = await getModule();
  const runtime = QuickJS.newRuntime();
  runtime.setMemoryLimit(64 * 1024 * 1024);
  runtime.setMaxStackSize(512 * 1024);
  runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + 5000));
  const vm = runtime.newContext();
  let failure;
  const unwrap = (r) => {
    if (r.error) {
      const e = vm.dump(r.error); r.error.dispose();
      throw new Error(e && e.message ? `${e.name}: ${e.message}` : String(e));
    }
    return r.value;
  };
  const evalString = (code, name) => { const h = unwrap(vm.evalCode(code, name)); const v = vm.dump(h); h.dispose(); return v; };
  try {
    evalString(FAKE, 'fake-env.js');
    evalString(RUNTIME, 'runtime.js');
    evalString(`__boot(${JSON.stringify(JSON.stringify({ files: input.files, actions: input.actions || [], settings: input.settings || {} }))})`, 'boot.js');
    for (let i = 0; i < 5000; i++) {
      const jobs = runtime.executePendingJobs(100000);
      if (jobs.error) { jobs.error.dispose(); throw new Error('Execution stopped (time or memory limit). Check for an endless loop.'); }
      if (!evalString('__step()', 'step.js') && !runtime.hasPendingJob()) break;
    }
  } catch (e) {
    failure = /interrupted/i.test(e.message) ? 'Execution stopped after 5 seconds. Check for an endless loop.' : e.message;
  }
  let result;
  try {
    runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + 2000));
    result = JSON.parse(evalString('__result()', 'result.js'));
  } catch (e) {
    result = { ok: false, messages: [], commands: [], channels: [], roles: [], members: [], events: [], logs: [], warnings: [], errors: [] };
    failure = failure || e.message;
  }
  if (failure) { result.ok = false; result.errors.push({ message: failure, actionIndex: -1 }); }
  try { vm.dispose(); runtime.dispose(); } catch (_) { modulePromise = undefined; }
  return result;
}

const textOf = (m) => {
  const parts = [m.content];
  for (const e of m.embeds || []) parts.push(e.title, e.description, e.footer && e.footer.text, ...(e.fields || []).flatMap((f) => [f.name, f.value]));
  const walk = (l) => (l || []).forEach((c) => { parts.push(c.content, c.label, c.placeholder); walk(c.components); if (c.accessory) walk([c.accessory]); });
  walk(m.components);
  return parts.filter(Boolean).join('\n');
};

// A test replays its actions from a fresh server, then checks what the LAST action produced.
async function runTests(files, tests, settings) {
  if (!Array.isArray(tests) || !tests.length || tests.length > 40) throw new Error('tests must be an array of 1 to 40 items');
  const results = [];
  const started = Date.now();
  for (const t of tests) {
    if (Date.now() - started > 45000) { results.push({ name: t.name, pass: false, failures: ['Skipped: test run time limit reached'] }); continue; }
    const actions = t.actions || [];
    const r = await run({ files, actions, settings });
    const last = actions.length - 1;
    const before = actions.length > 1 ? await run({ files, actions: actions.slice(0, -1), settings }) : { messages: [] };
    const old = new Map(before.messages.map((m) => [m.id, JSON.stringify(m)]));
    const changed = r.messages.filter((m) => !m.deleted && old.get(m.id) !== JSON.stringify(m) && (m.bot || m.actionIndex !== last));
    const text = changed.map(textOf).join('\n');
    const x = t.expect || {};
    const failures = [];
    const has = (s) => text.toLowerCase().includes(String(s).toLowerCase());
    if (x.noErrors !== false) r.errors.forEach((e) => failures.push('Error: ' + e.message));
    if (x.error !== undefined && !r.errors.some((e) => e.message.includes(x.error))) failures.push(`Expected an error containing "${x.error}"`);
    [].concat(x.contains || []).forEach((s) => has(s) || failures.push(`Reply should contain "${s}". Got: ${JSON.stringify(text.slice(0, 200))}`));
    [].concat(x.notContains || []).forEach((s) => has(s) && failures.push(`Reply should not contain "${s}"`));
    if (x.ephemeral !== undefined && !changed.some((m) => !!m.ephemeral === x.ephemeral)) failures.push(`Expected ${x.ephemeral ? 'a private' : 'a public'} reply`);
    if (x.noReply && changed.length) failures.push('Expected no reply');
    if (x.hasComponent && !JSON.stringify(changed.map((m) => m.components)).includes(`"custom_id":"${x.hasComponent}"`)) failures.push(`Expected component "${x.hasComponent}"`);
    if (x.event && !r.events.some((e) => e.text.toLowerCase().includes(String(x.event).toLowerCase()))) failures.push(`Expected event "${x.event}"`);
    if (x.modal && (!r.modal || r.modal.customId !== x.modal)) failures.push(`Expected modal "${x.modal}"`);
    results.push({ name: t.name || `test ${results.length + 1}`, pass: !failures.length, failures });
  }
  const passed = results.filter((r) => r.pass).length;
  return { passed, failed: results.length - passed, results };
}

module.exports = { run, runTests, textOf };
