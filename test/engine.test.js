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
  ].join('\\n');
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
      .join('\\n')
  );
  assert.equal(result.passed, 1);
});
