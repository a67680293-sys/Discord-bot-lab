// Sample bot shown when the lab is first opened. Also used by the tests.
const DEMO = `const { Client, GatewayIntentBits, SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, MessageFlags, PermissionFlagsBits } = require('discord.js');

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMembers] });

client.once('ready', async () => {
  await client.application.commands.set([
    new SlashCommandBuilder().setName('ping').setDescription('Check the bot'),
    new SlashCommandBuilder().setName('ticket').setDescription('Open a support ticket'),
    new SlashCommandBuilder().setName('purge').setDescription('Delete messages')
      .addIntegerOption(o => o.setName('count').setDescription('How many').setRequired(true)),
  ]);
  console.log('Logged in as ' + client.user.tag);
});

client.on('messageCreate', m => {
  if (m.author.bot) return;
  if (m.content === '!hello') m.reply('Hello **' + m.author.username + '**! 👋');
});

client.on('guildMemberAdd', member => {
  const channel = member.guild.channels.cache.find(c => c.name === 'general');
  channel.send('Welcome ' + member.toString() + '!');
});

client.on('interactionCreate', async i => {
  if (i.isChatInputCommand() && i.commandName === 'ping') {
    return i.reply('🏓 Pong! ' + client.ws.ping + 'ms');
  }
  if (i.isChatInputCommand() && i.commandName === 'ticket') {
    const embed = new EmbedBuilder().setColor('#5865f2').setTitle('🎫 Support').setDescription('Press the button to tell us what is wrong.');
    const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('open').setLabel('Open ticket').setStyle(ButtonStyle.Primary));
    return i.reply({ embeds: [embed], components: [row] });
  }
  if (i.isChatInputCommand() && i.commandName === 'purge') {
    if (!i.memberPermissions.has(PermissionFlagsBits.ManageMessages)) {
      return i.reply({ content: '⛔ You need Manage Messages.', flags: MessageFlags.Ephemeral });
    }
    const deleted = await i.channel.bulkDelete(i.options.getInteger('count'));
    return i.reply({ content: 'Deleted ' + deleted.size + ' messages.', flags: MessageFlags.Ephemeral });
  }
  if (i.isButton() && i.customId === 'open') {
    const modal = new ModalBuilder().setCustomId('ticket-form').setTitle('New ticket');
    modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('issue').setLabel('What is wrong?').setStyle(TextInputStyle.Paragraph)));
    return i.showModal(modal);
  }
  if (i.isModalSubmit() && i.customId === 'ticket-form') {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const ch = await i.guild.channels.create({ name: 'ticket-' + i.user.username });
    await ch.send('Ticket from ' + i.user.toString() + ': ' + i.fields.getTextInputValue('issue'));
    await i.editReply('✅ Created ' + ch.toString());
  }
});

client.login(process.env.DISCORD_TOKEN);
`;
const TESTS = [
  { name: '/ping replies', actions: [{ type: 'slash', command: 'ping' }], expect: { contains: 'Pong' } },
  { name: '!hello greets', actions: [{ type: 'message', content: '!hello' }], expect: { contains: 'Hello **alice**' } },
  { name: 'member cannot purge', actions: [{ type: 'slash', command: 'purge', options: { count: 2 } }], expect: { contains: 'need Manage Messages', ephemeral: true } },
  { name: 'mod can purge', actions: [{ type: 'message', content: 'spam' }, { type: 'slash', user: 'mod', command: 'purge', options: { count: 1 } }], expect: { contains: 'Deleted 1', event: 'Bulk deleted' } },
  { name: 'ticket button opens form', actions: [{ type: 'slash', command: 'ticket' }, { type: 'click', customId: 'open' }], expect: { modal: 'ticket-form' } },
  { name: 'ticket form creates channel', actions: [{ type: 'slash', command: 'ticket' }, { type: 'click', customId: 'open' }, { type: 'modal', fields: { issue: 'Login broken' } }], expect: { contains: 'Created', ephemeral: true, event: 'ticket-alice' } },
  { name: 'welcome message', actions: [{ type: 'join', user: 'carol' }], expect: { contains: 'Welcome' } },
];
module.exports = { DEMO, TESTS };
