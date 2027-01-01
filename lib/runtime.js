// Runs INSIDE the QuickJS sandbox. A fake discord.js plus a fake Discord server.
(function () {
'use strict';
var S, FILES, MODULES = {}, timers = [], timerId = 1, clock = 0, actionQueue = [], current = null, client = null, idSeq = 1000, phase = 'idle';

function id() { return String(++idSeq); }
function err(message, stack) { S.errors.push({ message: String(message), actionIndex: current ? current.index : -1, stack: stack ? String(stack).split('\n').slice(0, 4).join('\n') : undefined }); }
function fail(e) { err(e && e.name ? e.name + ': ' + e.message : e, e && e.stack); }
function warn(m) { if (S.warnings.indexOf(m) < 0) S.warnings.push(m); }
function DiscordError(m, code) { var e = new Error(m); e.name = 'DiscordAPIError'; e.code = code; return e; }
function fmt(a) { return a.map(function (x) { if (typeof x === 'string') return x; if (x && x.stack !== undefined && x.message !== undefined) return x.name + ': ' + x.message; try { return JSON.stringify(x); } catch (e) { return String(x); } }).join(' '); }
function log(level, a) { if (S.logs.length < 300) S.logs.push({ level: level, text: fmt(a).slice(0, 2000), actionIndex: current ? current.index : -1 }); }
globalThis.console = { log: function () { log('log', [].slice.call(arguments)); }, info: function () { log('log', [].slice.call(arguments)); }, debug: function () { log('log', [].slice.call(arguments)); }, warn: function () { log('warn', [].slice.call(arguments)); }, error: function () { log('error', [].slice.call(arguments)); } };

// deterministic time and randomness
var seed = 42; Math.random = function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
var EPOCH = 1767225600000, RealDate = Date;
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(EPOCH + clock); } static now() { return EPOCH + clock; } };
globalThis.setTimeout = function (fn, ms) { var t = { id: timerId++, at: clock + Math.max(0, +ms || 0), fn: fn, args: [].slice.call(arguments, 2), every: 0 }; timers.push(t); return t.id; };
globalThis.setInterval = function (fn, ms) { var t = { id: timerId++, at: clock + Math.max(1, +ms || 1), fn: fn, args: [].slice.call(arguments, 2), every: Math.max(1, +ms || 1) }; timers.push(t); return t.id; };
globalThis.setImmediate = function (fn) { return setTimeout(fn, 0); };
globalThis.clearTimeout = globalThis.clearInterval = function (i) { timers = timers.filter(function (t) { return t.id !== i; }); };

/*
 * Deterministic, allow-listed API fixtures for offline command testing.
 * These are simulated responses; no outbound HTTP request is ever made.
 */
globalThis.fetch = async function (input, init) {
  var raw = input && typeof input.url === 'string' ? input.url : String(input);
  var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
  if (method !== 'GET') throw new Error('Bot Lab API fixtures support GET only; no live request was sent.');
  var url = raw.split('#')[0].split('?')[0].replace(/\/+$/, '');
  var payload;
  if (url === 'https://nekos.best/api/v2/neko') {
    payload = { results: [{ url: 'https://mock-api.invalid/nekos-best/neko.png', artist_name: 'Simulated Artist', artist_href: 'https://mock-api.invalid/artist', source_url: 'https://mock-api.invalid/source' }] };
  } else if (url === 'https://api.waifu.pics/sfw/neko') {
    payload = { url: 'https://mock-api.invalid/waifu-pics/neko.png' };
  } else if (url === 'https://api.jikan.moe/v4/random/anime') {
    payload = { data: [{ mal_id: 1, url: 'https://mock-api.invalid/anime/1', title: 'Simulated Anime', title_english: 'Simulated Anime', images: { jpg: { image_url: 'https://mock-api.invalid/anime/1.jpg' } } }] };
  } else {
    throw new Error('External network is disabled in Bot Lab. No live request was sent. Supported mock GET endpoints: https://nekos.best/api/v2/neko, https://api.waifu.pics/sfw/neko, https://api.jikan.moe/v4/random/anime');
  }
  var body = JSON.stringify(payload);
  return {
    ok: true, status: 200, statusText: 'OK', url: url,
    headers: { get: function (name) { return String(name).toLowerCase() === 'content-type' ? 'application/json' : null; } },
    json: async function () { return JSON.parse(body); },
    text: async function () { return body; }
  };
};

class Collection extends Map {
  find(f) { for (var [k, v] of this) if (f(v, k, this)) return v; }
  filter(f) { var c = new Collection(); for (var [k, v] of this) if (f(v, k, this)) c.set(k, v); return c; }
  map(f) { return [...this].map(function (e) { return f(e[1], e[0]); }); }
  some(f) { return !!this.find(f); }
  every(f) { for (var [k, v] of this) if (!f(v, k, this)) return false; return true; }
  reduce(f, a) { for (var [k, v] of this) a = f(a, v, k, this); return a; }
  first(n) { var a = [...this.values()]; return n === undefined ? a[0] : a.slice(0, n); }
  last() { return [...this.values()].pop(); }
  random() { var a = [...this.values()]; return a[Math.floor(Math.random() * a.length)]; }
  toJSON() { return [...this.values()]; }
  get cache() { return this; }
}
class EventEmitter {
  constructor() { this._l = {}; }
  on(e, f) { e = e === 'ready' ? 'clientReady' : e; (this._l[e] = this._l[e] || []).push({ f: f }); return this; }
  addListener(e, f) { return this.on(e, f); }
  once(e, f) { e = e === 'ready' ? 'clientReady' : e; (this._l[e] = this._l[e] || []).push({ f: f, once: true }); return this; }
  off(e, f) { this._l[e] = (this._l[e] || []).filter(function (x) { return x.f !== f; }); return this; }
  setMaxListeners() { return this; }
  listenerCount(e) { return (this._l[e] || []).length; }
  emit(e, ...a) {
    var list = (this._l[e] || []).slice(); var self = this;
    this._l[e] = (this._l[e] || []).filter(function (x) { return !x.once; });
    list.forEach(function (x) { try { var r = x.f.apply(self, a); if (r && r.then) r.then(null, fail); } catch (ex) { fail(ex); } });
    return list.length > 0;
  }
}

var PERMS = ['CreateInstantInvite','KickMembers','BanMembers','Administrator','ManageChannels','ManageGuild','AddReactions','ViewAuditLog','ViewChannel','SendMessages','ManageMessages','EmbedLinks','AttachFiles','ReadMessageHistory','MentionEveryone','Connect','Speak','ManageNicknames','ManageRoles','ModerateMembers','UseApplicationCommands','CreatePublicThreads','SendMessagesInThreads','ManageThreads','ManageWebhooks'];
var Flags = {}; PERMS.forEach(function (p, i) { Flags[p] = 1n << BigInt(i); });
function permName(x) { if (typeof x === 'bigint' || (typeof x === 'string' && /^\d+$/.test(x))) return PERMS.find(function (p) { return Flags[p] === BigInt(x); }) || String(x); return String(x).replace(/_([A-Z])([A-Z]*)/g, function (m, a, b) { return a + b.toLowerCase(); }).replace(/^([A-Z])([A-Z]+)$/, function (m, a, b) { return a + b.toLowerCase(); }); }
class PermissionsBitField {
  constructor(list) { this.list = [].concat(list || []).map(permName); }
  has(p) { if (this.list.indexOf('Administrator') >= 0) return true; var l = this.list; return [].concat(p && p.list ? p.list : p).every(function (x) { return l.indexOf(permName(x)) >= 0; }); }
  toArray() { return this.list.slice(); }
  missing(p) { var s = this; return [].concat(p).map(permName).filter(function (x) { return !s.has(x); }); }
  get bitfield() { return this.list.reduce(function (a, p) { return a | (Flags[p] || 0n); }, 0n); }
}
PermissionsBitField.Flags = Flags;

// ---------- builders ----------
function bits(x) { return x && x.toJSON ? x.toJSON() : x; }
class Builder {
  constructor(d) { this.data = Object.assign({}, d && d.data ? d.data : d); }
  set(k, v) { this.data[k] = v; return this; }
  push(k, items) { this.data[k] = (this.data[k] || []).concat(items.length === 1 && Array.isArray(items[0]) ? items[0] : items); return this; }
  toJSON() { var o = {}; for (var k in this.data) { var v = this.data[k]; o[k] = Array.isArray(v) ? v.map(bits) : bits(v); } return o; }
}
function methods(C, map) { Object.keys(map).forEach(function (m) { var k = map[m]; C.prototype[m] = function (v) { return this.set(k, v === undefined ? true : v); }; }); }
class EmbedBuilder extends Builder { addFields(...f) { return this.push('fields', f); } setFields(...f) { this.data.fields = []; return this.push('fields', f); } setFooter(v) { return this.set('footer', v); } setAuthor(v) { return this.set('author', v); } setThumbnail(u) { return this.set('thumbnail', { url: u }); } setImage(u) { return this.set('image', { url: u }); } setTimestamp(v) { return this.set('timestamp', new Date(v === undefined ? Date.now() : v).toISOString()); } setColor(c) { if (typeof c === 'string') c = c[0] === '#' ? parseInt(c.slice(1), 16) : (Colors[c] !== undefined ? Colors[c] : 0); if (Array.isArray(c)) c = (c[0] << 16) + (c[1] << 8) + c[2]; return this.set('color', c); } static from(d) { return new EmbedBuilder(d); } }
methods(EmbedBuilder, { setTitle: 'title', setDescription: 'description', setURL: 'url' });
class ButtonBuilder extends Builder { constructor(d) { super(d); this.data.type = 2; } setEmoji(e) { return this.set('emoji', typeof e === 'string' ? { name: e } : e); } static from(d) { return new ButtonBuilder(d); } }
methods(ButtonBuilder, { setCustomId: 'custom_id', setLabel: 'label', setStyle: 'style', setURL: 'url', setDisabled: 'disabled' });
class SelectBuilder extends Builder { constructor(d, t) { super(d); this.data.type = t; } addOptions(...o) { return this.push('options', o); } setOptions(...o) { this.data.options = []; return this.push('options', o); } }
methods(SelectBuilder, { setCustomId: 'custom_id', setPlaceholder: 'placeholder', setMinValues: 'min_values', setMaxValues: 'max_values', setDisabled: 'disabled' });
function select(t) { return class extends SelectBuilder { constructor(d) { super(d, t); } }; }
class OptionBuilder extends Builder {}
methods(OptionBuilder, { setLabel: 'label', setValue: 'value', setDescription: 'description', setDefault: 'default', setEmoji: 'emoji' });
class ActionRowBuilder extends Builder { constructor(d) { super(d); this.data.type = 1; this.data.components = this.data.components || []; } addComponents(...c) { return this.push('components', c); } setComponents(...c) { this.data.components = []; return this.push('components', c); } get components() { return this.data.components; } static from(d) { var j = bits(d); return new ActionRowBuilder({ components: (j.components || []).map(function (c) { return c.type === 2 ? new ButtonBuilder(c) : new SelectBuilder(c, c.type); }) }); } }
class ModalBuilder extends Builder { addComponents(...c) { return this.push('components', c); } addLabelComponents(...c) { return this.push('components', c); } }
methods(ModalBuilder, { setCustomId: 'custom_id', setTitle: 'title' });
class TextInputBuilder extends Builder { constructor(d) { super(d); this.data.type = 4; } }
methods(TextInputBuilder, { setCustomId: 'custom_id', setLabel: 'label', setStyle: 'style', setPlaceholder: 'placeholder', setRequired: 'required', setMinLength: 'min_length', setMaxLength: 'max_length', setValue: 'value' });
class LabelBuilder extends Builder { constructor(d) { super(d); this.data.type = 18; } setTextInputComponent(c) { return this.set('component', c); } setStringSelectMenuComponent(c) { return this.set('component', c); } }
methods(LabelBuilder, { setLabel: 'label', setDescription: 'description' });
class TextDisplayBuilder extends Builder { constructor(d) { super(d); this.data.type = 10; } }
methods(TextDisplayBuilder, { setContent: 'content' });
class SeparatorBuilder extends Builder { constructor(d) { super(d); this.data.type = 14; } }
methods(SeparatorBuilder, { setDivider: 'divider', setSpacing: 'spacing' });
class SectionBuilder extends Builder { constructor(d) { super(d); this.data.type = 9; } addTextDisplayComponents(...c) { return this.push('components', c); } setButtonAccessory(a) { return this.set('accessory', a); } setThumbnailAccessory(a) { return this.set('accessory', a); } }
class ContainerBuilder extends Builder { constructor(d) { super(d); this.data.type = 17; this.data.components = []; } addTextDisplayComponents(...c) { return this.push('components', c); } addSeparatorComponents(...c) { return this.push('components', c); } addActionRowComponents(...c) { return this.push('components', c); } addSectionComponents(...c) { return this.push('components', c); } setAccentColor(c) { return this.set('accent_color', c); } }

class SlashOption extends Builder { addChoices(...c) { return this.push('choices', c); } }
methods(SlashOption, { setName: 'name', setDescription: 'description', setRequired: 'required', setAutocomplete: 'autocomplete', setMinValue: 'min_value', setMaxValue: 'max_value', setMinLength: 'min_length', setMaxLength: 'max_length', addChannelTypes: 'channel_types' });
var OPT = { Subcommand: 1, SubcommandGroup: 2, String: 3, Integer: 4, Boolean: 5, User: 6, Channel: 7, Role: 8, Mentionable: 9, Number: 10, Attachment: 11 };
class SlashCommandBuilder extends SlashOption { setDefaultMemberPermissions(p) { return this.set('default_member_permissions', p === null || p === undefined ? p : String(p)); } setDMPermission() { return this; } setContexts() { return this; } setIntegrationTypes() { return this; } setNSFW() { return this; } get name() { return this.data.name; } }
Object.keys(OPT).forEach(function (n) { SlashCommandBuilder.prototype['add' + n + (n.startsWith('Sub') ? '' : 'Option')] = function (f) { var o = new SlashCommandBuilder({ type: OPT[n] }); var r = typeof f === 'function' ? f(o) : f; return this.push('options', [r || o]); }; });

var Colors = { Default: 0, White: 0xffffff, Aqua: 0x1abc9c, Green: 0x57f287, Blue: 0x3498db, Yellow: 0xfee75c, Purple: 0x9b59b6, Gold: 0xf1c40f, Orange: 0xe67e22, Red: 0xed4245, Grey: 0x95a5a6, Blurple: 0x5865f2, Fuchsia: 0xeb459e, DarkRed: 0x992d22, DarkGreen: 0x1f8b4c };
function enumOf(o) { Object.keys(o).forEach(function (k) { if (typeof o[k] === 'number') o[o[k]] = k; }); return o; }
var Intents = enumOf({ Guilds: 1, GuildMembers: 2, GuildModeration: 4, GuildEmojisAndStickers: 8, GuildVoiceStates: 128, GuildPresences: 256, GuildMessages: 512, GuildMessageReactions: 1024, GuildMessageTyping: 2048, DirectMessages: 4096, DirectMessageReactions: 8192, MessageContent: 32768, GuildScheduledEvents: 65536 });
var MessageFlags = enumOf({ Ephemeral: 64, SuppressEmbeds: 4, IsComponentsV2: 32768 });

// ---------- messages ----------
var COMPONENT_TYPES = [1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 17];
function str(v, max, what) { if (v === undefined || v === null) return v; v = String(v); if (v.length > max) throw DiscordError('Invalid Form Body: ' + what + ' must be ' + max + ' or fewer in length (got ' + v.length + ')', 50035); return v; }
function checkEmbed(e) {
  str(e.title, 256, 'embed title'); str(e.description, 4096, 'embed description');
  if (e.fields) { if (e.fields.length > 25) throw DiscordError('Invalid Form Body: an embed allows 25 fields', 50035); e.fields.forEach(function (f) { if (!f.name || f.value === undefined || f.value === '') throw DiscordError('Invalid Form Body: every embed field needs a name and a value', 50035); str(f.name, 256, 'field name'); str(f.value, 1024, 'field value'); }); }
  return e;
}
function checkRows(rows, v2) {
  if (!v2 && rows.length > 5) throw DiscordError('Invalid Form Body: a message allows 5 action rows', 50035);
  var seen = {};
  (function walk(list) { list.forEach(function (c) {
    if (COMPONENT_TYPES.indexOf(c.type) < 0) throw DiscordError('Invalid Form Body: unknown component type ' + c.type, 50035);
    if (!v2 && c.type !== 1) throw DiscordError('Invalid Form Body: put buttons and menus inside an ActionRow (other layout components need MessageFlags.IsComponentsV2)', 50035);
    if (c.type === 1) { var cs = c.components || []; if (!cs.length || cs.length > 5) throw DiscordError('Invalid Form Body: an action row needs 1 to 5 components', 50035); cs.forEach(one); if (cs.length > 1 && cs.some(function (x) { return x.type !== 2; })) throw DiscordError('Invalid Form Body: a select menu must be alone in its row', 50035); }
    else if (c.components) walk2(c.components);
    if (c.accessory && c.accessory.type === 2) one(c.accessory);
  }); })(rows);
  function walk2(list) { list.forEach(function (c) { if (c.type === 1) c.components.forEach(one); else { if (c.accessory && c.accessory.type === 2) one(c.accessory); if (c.components) walk2(c.components); } }); }
  function one(x) {
    if (x.type === 2) { if (!x.style) throw DiscordError('Invalid Form Body: button style is required', 50035); if (x.style === 5) { if (!x.url) throw DiscordError('Invalid Form Body: link buttons need a URL', 50035); return; } if (!x.label && !x.emoji) throw DiscordError('Invalid Form Body: a button needs a label or emoji', 50035); str(x.label, 80, 'button label'); }
    else if (x.type === 3) { if (!x.options || !x.options.length || x.options.length > 25) throw DiscordError('Invalid Form Body: a string select needs 1 to 25 options', 50035); }
    if (!x.custom_id) throw DiscordError('Invalid Form Body: customId is required', 50035);
    str(x.custom_id, 100, 'customId'); if (seen[x.custom_id]) throw DiscordError('Invalid Form Body: duplicated customId "' + x.custom_id + '"', 50035); seen[x.custom_id] = 1;
  }
  return rows;
}
function normalize(p, partial) {
  if (typeof p === 'string') p = { content: p };
  p = p || {};
  var flags = [].concat(p.flags || []).reduce(function (a, f) { return a | Number(typeof f === 'string' ? MessageFlags[f] : f); }, 0);
  var out = { flags: flags, ephemeral: !!(p.ephemeral || (flags & 64)), v2: !!(flags & 32768) };
  if (p.ephemeral) warn('`ephemeral: true` is deprecated in discord.js; use flags: MessageFlags.Ephemeral');
  if (p.content !== undefined) out.content = str(p.content === null ? '' : p.content, 2000, 'content');
  if (p.embeds !== undefined) { if (p.embeds.length > 10) throw DiscordError('Invalid Form Body: 10 embeds maximum', 50035); out.embeds = p.embeds.map(function (e) { return checkEmbed(JSON.parse(JSON.stringify(bits(e)))); }); }
  if (p.components !== undefined) out.components = checkRows(JSON.parse(JSON.stringify(p.components.map(bits))), out.v2);
  if (p.files) { out.files = p.files.map(function (f) { return typeof f === 'string' ? f.split('/').pop() : (f.name || (f.data && f.data.name) || 'file'); }); }
  if (out.v2 && (out.content || (out.embeds && out.embeds.length))) throw DiscordError('Invalid Form Body: Components V2 messages cannot use content or embeds', 50035);
  if (!partial && !out.content && !(out.embeds || []).length && !(out.components || []).length && !out.files) throw DiscordError('Cannot send an empty message', 50006);
  return out;
}

var users = {}, channels = new Collection(), roles = new Collection(), members = new Collection(), messageObjs = new Collection(), guild;
class Role { constructor(d) { this.id = d.id; this.name = d.name; this.position = d.position || 1; this.permissions = new PermissionsBitField(d.permissions || []); this.color = d.color || 0; } toString() { return '<@&' + this.id + '>'; } }
class User { constructor(d) { this.id = d.id; this.username = d.username; this.globalName = d.username; this.displayName = d.username; this.bot = !!d.bot; this.discriminator = '0'; } get tag() { return this.username; } toString() { return '<@' + this.id + '>'; } displayAvatarURL() { return 'https://cdn.example/avatar/' + this.id + '.png'; } avatarURL() { return this.displayAvatarURL(); } send(p) { return Promise.resolve(post(dmChannel(this), client.user, p)); } createDM() { return Promise.resolve(dmChannel(this)); } }
class Member {
  constructor(user, roleNames) {
    this.user = user; this.id = user.id; this.nickname = null; this.guild = guild; var self = this;
    this._roles = new Set(roles.filter(function (r) { return roleNames.indexOf(r.name) >= 0 || r.name === '@everyone'; }).map(function (r) { return r.id; }));
    this.roles = {
      get cache() { return roles.filter(function (r) { return self._roles.has(r.id); }); },
      get highest() { return this.cache.map(function (r) { return r; }).sort(function (a, b) { return b.position - a.position; })[0]; },
      add: async function (r) { botNeeds('ManageRoles'); [].concat(r).forEach(function (x) { var role = roles.get(x.id || x); if (!role) throw DiscordError('Unknown Role', 10011); hierarchy(role.position); self._roles.add(role.id); event('role', 'Added role ' + role.name + ' to ' + user.username); }); return self; },
      remove: async function (r) { botNeeds('ManageRoles'); [].concat(r).forEach(function (x) { var role = roles.get(x.id || x); if (!role) throw DiscordError('Unknown Role', 10011); hierarchy(role.position); self._roles.delete(role.id); event('role', 'Removed role ' + role.name + ' from ' + user.username); }); return self; }
    };
  }
  get permissions() { var l = []; this.roles.cache.forEach(function (r) { l = l.concat(r.permissions.list); }); return new PermissionsBitField(l); }
  permissionsIn(channel) {
    // The simulator does not yet model channel permission overwrites. Use the
    // channel's permission resolver if available; otherwise preserve role permissions.
    if (channel && typeof channel.permissionsFor === 'function') return channel.permissionsFor(this);
    return this.permissions;
  }
  get displayName() { return this.nickname || this.user.username; }
  get manageable() { return this.id !== client.user.id && this.roles.highest.position < botPosition(); }
  get kickable() { return this.manageable && botPerms().has('KickMembers'); }
  get bannable() { return this.manageable && botPerms().has('BanMembers'); }
  get moderatable() { return this.manageable && botPerms().has('ModerateMembers') && !this.permissions.has('Administrator'); }
  toString() { return '<@' + this.id + '>'; }
  send(p) { return this.user.send(p); }
  async setNickname(n) { botNeeds('ManageNicknames'); hierarchy(this.roles.highest.position); this.nickname = n; return this; }
  async kick(reason) { botNeeds('KickMembers'); hierarchy(this.roles.highest.position); members.delete(this.id); event('kick', 'Kicked ' + this.user.username + (reason ? ': ' + reason : '')); return this; }
  async ban(o) { botNeeds('BanMembers'); hierarchy(this.roles.highest.position); members.delete(this.id); event('ban', 'Banned ' + this.user.username + (o && o.reason ? ': ' + o.reason : '')); return this; }
  async timeout(ms) { botNeeds('ModerateMembers'); hierarchy(this.roles.highest.position); event('timeout', (ms ? 'Timed out ' : 'Removed timeout from ') + this.user.username + (ms ? ' for ' + Math.round(ms / 1000) + 's' : '')); return this; }
}
function botMember() { return members.get(client.user.id); }
function botPerms() { return botMember().permissions; }
function botPosition() { return botMember().roles.highest.position; }
function botNeeds(p) { if (!botPerms().has(p)) throw DiscordError('Missing Permissions (bot needs ' + p + ')', 50013); }
function hierarchy(pos) { if (pos >= botPosition()) throw DiscordError('Missing Permissions (role hierarchy: the bot\'s highest role is not above the target)', 50013); }
function event(type, text) { S.events.push({ type: type, text: text, actionIndex: current ? current.index : -1 }); }

class Channel {
  constructor(name, type) { this.id = id(); this.name = name; this.type = type || 0; this.guild = guild; var self = this; this.messages = { cache: new Collection(), fetch: async function (o) { if (typeof o === 'string') { var m = self.messages.cache.get(o); if (!m) throw DiscordError('Unknown Message', 10008); return m; } return new Collection([...self.messages.cache].reverse().slice(0, (o && o.limit) || 50)); } }; }
  get guildId() { return this.guild && this.guild.id; }
  isTextBased() { return this.type !== 2 && this.type !== 4; }
  isDMBased() { return this.type === 1; }
  isThread() { return this.type === 11; }
  toString() { return '<#' + this.id + '>'; }
  async send(p) { if (!this.isDMBased()) botNeeds('SendMessages'); return post(this, client.user, p); }
  async sendTyping() {}
  permissionsFor(m) { m = members.get((m && m.id) || m); return m ? m.permissions : null; }
  async bulkDelete(n) { botNeeds('ManageMessages'); var list = [...this.messages.cache.values()].filter(function (m) { return !m.deleted && !m.ephemeral; }); var take = typeof n === 'number' ? list.slice(-n) : [...(n.values ? n.values() : n)]; if (typeof n === 'number' && (n < 1 || n > 100)) throw DiscordError('Invalid Form Body: bulkDelete takes 1 to 100', 50035); take.forEach(function (m) { m.deleted = true; m._rec.deleted = true; }); event('purge', 'Bulk deleted ' + take.length + ' message(s) in #' + this.name); return new Collection(take.map(function (m) { return [m.id, m]; })); }
  async delete() { botNeeds('ManageChannels'); channels.delete(this.id); event('channel', 'Deleted #' + this.name); return this; }
  async setName(n) { botNeeds('ManageChannels'); this.name = n; return this; }
  get threads() { var self = this; return { create: async function (o) { var c = addChannel(o.name, 11); c.parentId = self.id; event('thread', 'Created thread ' + o.name); return c; } }; }
  get permissionOverwrites() { return { create: async function () { warn('permissionOverwrites are accepted but not enforced by the simulator'); }, edit: async function () { warn('permissionOverwrites are accepted but not enforced by the simulator'); }, set: async function () { warn('permissionOverwrites are accepted but not enforced by the simulator'); } }; }
  createMessageComponentCollector(o) { return collector(o, this.id, null); }
  awaitMessageComponent(o) { return awaitOne(o, this.id, null); }
}
function addChannel(name, type) { var c = new Channel(name, type); channels.set(c.id, c); return c; }
function dmChannel(u) { var n = '@' + u.username, c = channels.find(function (x) { return x.name === n; }); return c || addChannel(n, 1); }

class Message {
  constructor(channel, author, data, extra) {
    this.id = id(); this.channel = channel; this.channelId = channel.id; this.guild = channel.isDMBased() ? null : guild; this.guildId = this.guild && guild.id; this.author = author; this.member = this.guild ? members.get(author.id) : null; this.createdTimestamp = Date.now(); this.createdAt = new Date(); this.system = false; this.webhookId = null; this.deleted = false; this.ephemeral = !!data.ephemeral;
    this._rec = { id: this.id, channel: channel.name, author: author.username, authorId: author.id, bot: author.bot, time: clock, actionIndex: current ? current.index : -1, content: '', embeds: [], components: [], files: [], reactions: [], ephemeral: this.ephemeral, visibleTo: extra && extra.visibleTo, replyTo: extra && extra.replyTo, usedCommand: extra && extra.usedCommand, v2: !!data.v2, edited: false, deleted: false, thinking: false };
    this._apply(data);
    this.mentions = mentionsOf(this.content);
  }
  _apply(d) { var r = this._rec; ['content', 'embeds', 'components', 'files'].forEach(function (k) { if (d[k] !== undefined) r[k] = d[k]; }); if (d.v2) r.v2 = true; this.content = r.content; this.embeds = r.embeds.map(function (e) { return Object.assign({ data: e, toJSON: function () { return e; } }, e); }); this.components = r.components.map(function (c) { return Object.assign({ toJSON: function () { return c; } }, c); }); this.attachments = new Collection(); }
  get url() { return 'https://discord.invalid/' + this.channelId + '/' + this.id; }
  inGuild() { return !!this.guild; }
  async reply(p) { botNeeds('SendMessages'); return post(this.channel, client.user, p, { replyTo: this.author.username }); }
  async edit(p) { if (this.author.id !== client.user.id) throw DiscordError('Cannot edit a message authored by another user', 50005); var d = normalize(p, true); this._apply(d); this._rec.edited = true; this._rec.thinking = false; return this; }
  async delete() { if (this.author.id !== client.user.id) botNeeds('ManageMessages'); if (this.deleted) throw DiscordError('Unknown Message', 10008); this.deleted = this._rec.deleted = true; return this; }
  async react(e) { botNeeds('AddReactions'); react(this, String(e), client.user); return {}; }
  async pin() { botNeeds('ManageMessages'); this.pinned = true; event('pin', 'Pinned a message'); return this; }
  async fetch() { return this; }
  async startThread(o) { return this.channel.threads.create(o); }
  createReactionCollector(o) { var c = new EventEmitter(); warn('reaction collectors receive react actions only while the script is running'); c.stop = function () {}; this._rc = (this._rc || []).concat({ c: c, filter: o && o.filter }); return c; }
  createMessageComponentCollector(o) { return collector(o, this.channelId, this.id); }
  awaitMessageComponent(o) { return awaitOne(o, this.channelId, this.id); }
}
function react(msg, emoji, user) { var r = msg._rec.reactions.find(function (x) { return x.emoji === emoji; }); if (!r) msg._rec.reactions.push(r = { emoji: emoji, users: [] }); if (r.users.indexOf(user.username) < 0) r.users.push(user.username); return r; }
function mentionsOf(content) { var u = new Collection(), m = new Collection(), c = new Collection(), r = new Collection(); String(content || '').replace(/<(@&|@!?|#)(\d+)>/g, function (_, k, i) { if (k === '#') { if (channels.get(i)) c.set(i, channels.get(i)); } else if (k === '@&') { if (roles.get(i)) r.set(i, roles.get(i)); } else if (members.get(i)) { u.set(i, members.get(i).user); m.set(i, members.get(i)); } }); return { users: u, members: m, channels: c, roles: r, everyone: /@everyone|@here/.test(content), has: function (x) { var i = x.id || x; return u.has(i) || r.has(i) || c.has(i); } }; }
function post(channel, author, payload, extra) { var m = new Message(channel, author, normalize(payload), extra); channel.messages.cache.set(m.id, m); messageObjs.set(m.id, m); S.messages.push(m._rec); if (S.messages.length > 300) throw new Error('Too many messages: your bot is probably replying to itself or looping'); if (author.bot && client) client.emit('messageCreate', m); return m; }

// ---------- collectors ----------
var collectors = [];
function collector(o, channelId, messageId) {
  o = o || {}; var c = new EventEmitter(); c.filter = o.filter; c.channelId = channelId; c.messageId = messageId; c.type = o.componentType; c.collected = new Collection(); c.ended = false; c.max = o.max || 0;
  c.stop = function (reason) { if (c.ended) return; c.ended = true; collectors = collectors.filter(function (x) { return x !== c; }); clearTimeout(c.timer); c.emit('end', c.collected, reason || 'user'); };
  if (o.time) c.timer = setTimeout(function () { c.stop('time'); }, o.time);
  collectors.push(c); return c;
}
function awaitOne(o, channelId, messageId) { return new Promise(function (res, rej) { var c = collector(Object.assign({}, o, { max: 1 }), channelId, messageId); c.on('end', function (col, reason) { if (col.size) res(col.first()); else rej(new Error('Collector received no interactions before ending with reason: ' + reason)); }); }); }

// ---------- interactions ----------
class Interaction {
  constructor(kind, a, member, channel, extra) {
    this.kind = kind; this.id = id(); this.user = member.user; this.member = member; this.guild = guild; this.guildId = guild.id; this.channel = channel; this.channelId = channel.id; this.client = client; this.createdTimestamp = Date.now(); this.replied = false; this.deferred = false; this._acked = false; this._start = clock; this.memberPermissions = member.permissions; this.appPermissions = botPerms(); this.locale = 'en-US';
    Object.assign(this, extra || {});
  }
  inGuild() { return true; }
  inCachedGuild() { return true; }
  isChatInputCommand() { return this.kind === 'slash'; }
  isCommand() { return this.kind === 'slash' || this.kind === 'context'; }
  isContextMenuCommand() { return this.kind === 'context'; }
  isUserContextMenuCommand() { return this.kind === 'context' && !this.targetMessage; }
  isMessageContextMenuCommand() { return this.kind === 'context' && !!this.targetMessage; }
  isButton() { return this.kind === 'click'; }
  isStringSelectMenu() { return this.kind === 'select'; }
  isAnySelectMenu() { return this.kind === 'select'; }
  isSelectMenu() { return this.kind === 'select'; }
  isUserSelectMenu() { return this.kind === 'select' && this.componentType === 5; }
  isRoleSelectMenu() { return this.kind === 'select' && this.componentType === 6; }
  isChannelSelectMenu() { return this.kind === 'select' && this.componentType === 8; }
  isMessageComponent() { return this.kind === 'click' || this.kind === 'select'; }
  isModalSubmit() { return this.kind === 'modal'; }
  isAutocomplete() { return this.kind === 'autocomplete'; }
  isRepliable() { return this.kind !== 'autocomplete'; }
  isFromMessage() { return !!this.message; }
  _ack() {
    if (this._acked) throw DiscordError('InteractionAlreadyReplied: the reply to this interaction has already been sent or deferred', 40060);
    if (clock - this._start >= 3000) throw DiscordError('Unknown interaction (the bot answered after ' + (clock - this._start) + 'ms; Discord allows 3000ms. Call deferReply() first)', 10062);
    this._acked = true;
  }
  _post(p, extra) { var d = normalize(p); var m = post(this.channel, client.user, p, Object.assign({ visibleTo: d.ephemeral ? this.user.username : undefined, usedCommand: this.commandName ? { user: this.user.username, name: this.commandName } : undefined }, extra)); return m; }
  async reply(p) { if (this.kind === 'autocomplete') throw new Error('Use respond() for autocomplete'); this._ack(); this.replied = true; this._msg = this._post(p); return p && (p.fetchReply || p.withResponse) ? (p.withResponse ? Object.assign({ resource: { message: this._msg } }, this._msg) : this._msg) : this._response(); }
  _response() { var self = this; return { id: this._msg.id, fetch: async function () { return self._msg; }, createMessageComponentCollector: function (o) { return self._msg.createMessageComponentCollector(o); }, awaitMessageComponent: function (o) { return self._msg.awaitMessageComponent(o); }, resource: { message: this._msg } }; }
  async deferReply(o) { this._ack(); this.deferred = true; var eph = !!(o && (o.ephemeral || (Number(o.flags) & 64))); this._msg = post(this.channel, client.user, { content: 'thinking…', flags: eph ? 64 : 0 }, { visibleTo: eph ? this.user.username : undefined, usedCommand: this.commandName ? { user: this.user.username, name: this.commandName } : undefined }); this._msg._rec.thinking = true; return this._response(); }
  async editReply(p) { if (!this._acked) throw DiscordError('InteractionNotReplied: call reply() or deferReply() before editReply()'); if (!this._msg) { this._msg = this.message; } var d = normalize(p, true); this._msg._apply(d); if (this._msg._rec.thinking) this._msg._rec.thinking = false; else this._msg._rec.edited = true; this.replied = true; return this._msg; }
  async followUp(p) { if (!this._acked) throw DiscordError('InteractionNotReplied: call reply() or deferReply() before followUp()'); if (this._msg && this._msg._rec.thinking) return this.editReply(p); return this._post(p); }
  async fetchReply() { if (!this._msg) throw DiscordError('Unknown Message', 10008); return this._msg; }
  async deleteReply() { if (this._msg) this._msg.deleted = this._msg._rec.deleted = true; }
  async update(p) { if (!this.message) throw new Error('update() only works on buttons, menus and modals from messages'); this._ack(); this.replied = true; this.message._apply(normalize(p, true)); this.message._rec.edited = true; this._msg = this.message; return this.message; }
  async deferUpdate() { this._ack(); this.deferred = true; this._msg = this.message; return this.message; }
  async showModal(m) {
    this._ack(); var j = JSON.parse(JSON.stringify(bits(m)));
    if (!j.custom_id || !j.title) throw DiscordError('Invalid Form Body: a modal needs customId and title', 50035); str(j.title, 45, 'modal title');
    var inputs = []; (j.components || []).forEach(function (row) { if (row.type === 18) inputs.push(Object.assign({ label: row.label }, row.component)); else (row.components || []).forEach(function (c) { inputs.push(c); }); });
    if (!inputs.length || inputs.length > 5) throw DiscordError('Invalid Form Body: a modal needs 1 to 5 inputs', 50035);
    inputs.forEach(function (c) { if (!c.custom_id || !c.label) throw DiscordError('Invalid Form Body: every modal input needs customId and label', 50035); str(c.label, 45, 'input label'); });
    S.modal = { customId: j.custom_id, title: j.title, inputs: inputs, user: this.user.username, channel: this.channel.name };
  }
  async respond(choices) { if (this._acked) throw DiscordError('Autocomplete already answered', 40060); if (choices.length > 25) throw DiscordError('Invalid Form Body: 25 choices maximum', 50035); this._acked = true; S.autocomplete = choices; }
}

function findComponent(a) {
  for (var i = S.messages.length - 1; i >= 0; i--) {
    var rec = S.messages[i]; if (rec.deleted || (a.messageId && rec.id !== a.messageId)) continue; if (rec.visibleTo && rec.visibleTo !== a.user) continue;
    var found = null; (function walk(l) { (l || []).forEach(function (c) { if (c.custom_id === a.customId) found = c; walk(c.components); if (c.accessory) walk([c.accessory]); }); })(rec.components);
    if (found) return { rec: rec, comp: found, msg: messageObjs.get(rec.id) };
  }
}
function optionsFor(a) {
  var o = a.options || {};
  var def = (S.commands.find(function (c) { return c.name === a.command; }) || {}).options || [];
  var sub = a.subcommand, group = a.group;
  if (group) def = ((def.find(function (x) { return x.name === group; }) || {}).options) || [];
  if (sub) def = ((def.find(function (x) { return x.name === sub; }) || {}).options) || [];
  def.forEach(function (d) { if (d.required && o[d.name] === undefined && !a.focused) throw new Error('Test action is invalid: /' + a.command + ' requires option "' + d.name + '"'); });
  Object.keys(o).forEach(function (k) { var d = def.find(function (x) { return x.name === k; }); if (def.length && !d) warn('/' + a.command + ' was used with option "' + k + '" that is not registered'); });
  function get(n, req) { if (o[n] === undefined || o[n] === null) { if (req) throw new Error('Required option "' + n + '" not found'); return null; } return o[n]; }
  function mem(v) { return members.find(function (m) { return m.user.username === String(v).replace(/^@/, '') || m.id === v; }) || null; }
  return {
    data: Object.keys(o).map(function (k) { return { name: k, value: o[k] }; }),
    getString: function (n, r) { var v = get(n, r); return v === null ? null : String(v); },
    getInteger: function (n, r) { var v = get(n, r); return v === null ? null : Math.trunc(Number(v)); },
    getNumber: function (n, r) { var v = get(n, r); return v === null ? null : Number(v); },
    getBoolean: function (n, r) { var v = get(n, r); return v === null ? null : v === true || v === 'true'; },
    getUser: function (n, r) { var v = get(n, r), m = v === null ? null : mem(v); return m ? m.user : null; },
    getMember: function (n) { var v = get(n); return v === null ? null : mem(v); },
    getRole: function (n, r) { var v = get(n, r); return v === null ? null : roles.find(function (x) { return x.name === v || x.id === v; }) || null; },
    getChannel: function (n, r) { var v = get(n, r); return v === null ? null : channels.find(function (x) { return x.name === String(v).replace(/^#/, '') || x.id === v; }) || null; },
    getMentionable: function (n) { var v = get(n); return v === null ? null : mem(v) || roles.find(function (x) { return x.name === v; }); },
    getAttachment: function (n) { var v = get(n); return v === null ? null : { name: String(v), url: 'https://cdn.example/' + v }; },
    getSubcommand: function (r) { if (!sub && r !== false) throw new Error('No subcommand specified for interaction'); return sub || null; },
    getSubcommandGroup: function () { return group || null; },
    getFocused: function (full) { var k = a.focused || Object.keys(o)[0]; return full ? { name: k, value: String(o[k] || '') } : String(o[k] || ''); }
  };
}

function userByName(n) { n = n || 'alice'; var m = members.find(function (x) { return x.user.username === n; }); if (!m) throw new Error('Test action is invalid: no member called "' + n + '"'); return m; }
function channelByName(n) { n = String(n || 'general').replace(/^#/, ''); var c = channels.find(function (x) { return x.name === n; }); if (!c) throw new Error('Test action is invalid: no channel called "' + n + '"'); return c; }

function dispatch(a) {
  var intents = client.intents;
  function has(n) { return (intents & Intents[n]) !== 0; }
  if (a.type === 'wait') return { until: clock + Math.min(+a.ms || 1000, 86400000) };
  if (a.type === 'join') {
    if (!a.user) throw new Error('Test action is invalid: join needs a user name');
    var u = new User({ id: id(), username: a.user }); var nm = new Member(u, []); members.set(u.id, nm); event('join', a.user + ' joined the server');
    if (!has('GuildMembers')) warn('guildMemberAdd will not fire without GatewayIntentBits.GuildMembers'); else client.emit('guildMemberAdd', nm);
    return {};
  }
  var member = userByName(a.user), channel = channelByName(a.channel);
  if (a.type === 'leave') { members.delete(member.id); event('leave', a.user + ' left'); if (has('GuildMembers')) client.emit('guildMemberRemove', member); else warn('guildMemberRemove will not fire without GatewayIntentBits.GuildMembers'); return {}; }
  if (a.type === 'message') {
    var m = new Message(channel, member.user, { content: String(a.content || '').slice(0, 2000) }); channel.messages.cache.set(m.id, m); messageObjs.set(m.id, m); S.messages.push(m._rec);
    if (!has('GuildMessages')) { warn('messageCreate will not fire without GatewayIntentBits.GuildMessages'); return {}; }
    if (!has('MessageContent') && m.content.indexOf('<@' + client.user.id + '>') < 0) { warn('message.content is empty without the MessageContent intent'); m.content = ''; }
    client.emit('messageCreate', m); return {};
  }
  if (a.type === 'react') {
    var target = a.messageId ? messageObjs.get(a.messageId) : [...messageObjs.values()].filter(function (x) { return x.channelId === channel.id && !x.deleted; }).pop();
    if (!target) throw new Error('Test action is invalid: there is no message to react to');
    var r = react(target, a.emoji || '👍', member.user);
    var reaction = { emoji: { name: r.emoji, toString: function () { return r.emoji; } }, message: target, count: r.users.length, partial: false, users: { remove: async function (x) { r.users = r.users.filter(function (n) { return n !== ((x && x.username) || (members.get(x) || { user: {} }).user.username); }); }, fetch: async function () { return new Collection(); } } };
    (target._rc || []).forEach(function (k) { if (!k.filter || k.filter(reaction, member.user)) k.c.emit('collect', reaction, member.user); });
    if (has('GuildMessageReactions')) client.emit('messageReactionAdd', reaction, member.user); else warn('messageReactionAdd will not fire without GatewayIntentBits.GuildMessageReactions');
    return {};
  }
  var it;
  if (a.type === 'slash' || a.type === 'autocomplete') {
    a.command = String(a.command || '').replace(/^\//, '');
    var def = S.commands.find(function (c) { return c.name === a.command; });
    if (!def) throw new Error('Command /' + a.command + ' is not registered. Register it with client.application.commands.set() or REST put. Registered: ' + (S.commands.map(function (c) { return '/' + c.name; }).join(', ') || 'none'));
    if (def.default_member_permissions && def.default_member_permissions !== '0') { var need = new PermissionsBitField(PERMS.filter(function (p) { return (BigInt(def.default_member_permissions) & Flags[p]) !== 0n; })); if (!member.permissions.has(need)) { S.messages.push({ id: id(), channel: channel.name, author: 'Discord', bot: true, system: true, content: a.user + ' cannot see /' + a.command + ' (missing ' + need.list.join(', ') + ')', embeds: [], components: [], files: [], reactions: [], ephemeral: true, visibleTo: a.user, actionIndex: current.index, time: clock }); return {}; } }
    var ctx = def.type === 2 || def.type === 3; var tm;
    if (def.type === 2) tm = userByName(a.target || 'bob');
    it = new Interaction(ctx ? 'context' : a.type, a, member, channel, { commandName: a.command, options: optionsFor(a), commandId: def.id });
    if (def.type === 2) { it.targetUser = tm.user; it.targetMember = tm; it.targetId = tm.id; }
    if (def.type === 3) { var msg = a.messageId ? messageObjs.get(a.messageId) : [...messageObjs.values()].filter(function (x) { return x.channelId === channel.id; }).pop(); it.targetMessage = msg; it.targetId = msg && msg.id; }
  } else if (a.type === 'click' || a.type === 'select') {
    var f = findComponent(a); if (!f) throw new Error('Test action is invalid: no visible component with customId "' + a.customId + '"');
    if (f.comp.disabled) throw new Error('Component "' + a.customId + '" is disabled');
    if (a.type === 'click' && f.comp.type !== 2) throw new Error('"' + a.customId + '" is a select menu; use a select action');
    it = new Interaction(a.type, a, member, channels.find(function (c) { return c.name === f.rec.channel; }) || channel, { customId: a.customId, componentType: f.comp.type, message: f.msg, values: [].concat(a.values || []) });
    it.component = Object.assign({ customId: f.comp.custom_id, data: f.comp }, f.comp);
    if (f.comp.type === 5) it.users = new Collection(it.values.map(function (v) { var x = userByName(v); return [x.id, x.user]; }));
    if (f.comp.type === 6) it.roles = new Collection(it.values.map(function (v) { var x = roles.find(function (r) { return r.name === v; }); return [x.id, x]; }));
  } else if (a.type === 'modal') {
    var md = S.modal; if (!md) throw new Error('Test action is invalid: no modal is open');
    if (a.customId && a.customId !== md.customId) throw new Error('The open modal is "' + md.customId + '", not "' + a.customId + '"');
    var fields = a.fields || {};
    md.inputs.forEach(function (i) { var v = String(fields[i.custom_id] || ''); if (i.required !== false && !v) throw new Error('Modal field "' + i.custom_id + '" is required'); if (i.max_length && v.length > i.max_length) throw new Error('Modal field "' + i.custom_id + '" is too long'); });
    it = new Interaction('modal', a, member, channelByName(md.channel), { customId: md.customId, message: md.message, fields: { getTextInputValue: function (k) { if (!md.inputs.some(function (i) { return i.custom_id === k; })) throw new Error('No modal field with customId "' + k + '"'); return String(fields[k] || ''); }, fields: new Collection(Object.keys(fields).map(function (k) { return [k, { customId: k, value: fields[k] }]; })) } });
    S.modal = null;
  } else throw new Error('Test action is invalid: unknown type "' + a.type + '"');

  var handled = false, waiting = it.kind === 'click' || it.kind === 'select';
  if (waiting) collectors.slice().forEach(function (c) {
    if (c.ended || (c.messageId && c.messageId !== it.message.id) || c.channelId !== it.channel.id || (c.type && c.type !== it.componentType)) return;
    var pass = true; try { pass = c.filter ? c.filter(it) : true; } catch (e) { fail(e); }
    if (pass && !(pass.then)) { handled = true; c.collected.set(it.id, it); c.emit('collect', it); if (c.max && c.collected.size >= c.max) c.stop('limit'); }
    else if (pass && pass.then) { handled = true; pass.then(function (ok) { if (ok) { c.collected.set(it.id, it); c.emit('collect', it); if (c.max && c.collected.size >= c.max) c.stop('limit'); } }, fail); }
  });
  if (client.emit('interactionCreate', it)) handled = true;
  if (!handled) err('No handler received this interaction (add client.on("interactionCreate", ...) or a collector)');
  return { interaction: it };
}

// ---------- module loader ----------
function norm(p) { var out = []; String(p).split('/').forEach(function (s) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); }); return out.join('/'); }
var pathMod = {
  join: function () { return '/' + norm([].slice.call(arguments).join('/')); },
  resolve: function () { var a = [].slice.call(arguments), r = ''; a.forEach(function (x) { r = x[0] === '/' ? x : r + '/' + x; }); return '/' + norm(r); },
  extname: function (p) { var m = /\.[^./]+$/.exec(p); return m ? m[0] : ''; },
  basename: function (p, e) { var b = String(p).split('/').pop(); return e && b.endsWith(e) ? b.slice(0, -e.length) : b; },
  dirname: function (p) { return '/' + norm(String(p).split('/').slice(0, -1).join('/')); }
};
function isDir(p) { p = norm(p); return p === '' || Object.keys(FILES).some(function (f) { return f.startsWith(p + '/'); }); }
function virtualDirEntries(p) {
  p = norm(p);
  if (!isDir(p)) throw new Error('ENOENT: no such directory ' + p);
  var prefix = p ? p + '/' : '';
  var names = new Set();
  Object.keys(FILES).forEach(function (f) { if (f.startsWith(prefix)) names.add(f.slice(prefix.length).split('/')[0]); });
  return [...names].map(function (name) {
    var full = prefix + name;
    var directory = isDir(full);
    return { name: name, isDirectory: function () { return directory; }, isFile: function () { return !directory && FILES[norm(full)] !== undefined; } };
  });
}
var fileDescriptors = {}, nextFileDescriptor = 10;
function writeVirtualFile(p, d) {
  p = norm(p);
  var parent = p.split('/').slice(0, -1).join('/');
  if (parent && !isDir(parent)) throw new Error('ENOENT: no such directory ' + parent);
  FILES[p] = typeof d === 'string' ? d : String(d);
  warn('Virtual filesystem writes last only for one test run');
}
function renameVirtualFile(from, to) {
  from = norm(from); to = norm(to);
  if (FILES[from] === undefined) throw new Error('ENOENT: no such file ' + from);
  FILES[to] = FILES[from]; delete FILES[from];
}
function unlinkVirtualFile(p) {
  p = norm(p);
  if (FILES[p] === undefined) throw new Error('ENOENT: no such file ' + p);
  delete FILES[p];
}
function openVirtualFile(p, flags) {
  p = norm(p);
  flags = String(flags || 'r');
  if (flags.indexOf('x') !== -1 && FILES[p] !== undefined) throw new Error('EEXIST: file exists ' + p);
  if (flags.indexOf('w') !== -1) FILES[p] = '';
  if (flags.indexOf('a') !== -1 && FILES[p] === undefined) FILES[p] = '';
  if (flags.indexOf('r') !== -1 && flags.indexOf('w') === -1 && flags.indexOf('a') === -1 && FILES[p] === undefined) throw new Error('ENOENT: no such file ' + p);
  var fd = nextFileDescriptor++;
  fileDescriptors[fd] = { path: p, flags: flags };
  return fd;
}
function writeDescriptor(fd, d) {
  var entry = fileDescriptors[fd];
  if (!entry) throw new Error('EBADF: bad file descriptor');
  var current = FILES[entry.path] || '';
  FILES[entry.path] = entry.flags.indexOf('a') !== -1 ? current + String(d) : String(d);
  warn('Virtual filesystem writes last only for one test run');
}
var fsMod = {
  existsSync: function (p) { return FILES[norm(p)] !== undefined || isDir(p); },
  mkdirSync: function (p, options) { p = norm(p); if (!p || options && options.recursive) return p; if (!isDir(p.split('/').slice(0, -1).join('/'))) throw new Error('ENOENT: no such directory ' + p); return p; },
  readdirSync: function (p, options) { var entries = virtualDirEntries(p); return options && options.withFileTypes ? entries : entries.map(function (e) { return e.name; }); },
  statSync: function (p) { var directory = isDir(p); var file = FILES[norm(p)] !== undefined; if (!directory && !file) throw new Error('ENOENT: no such path ' + p); return { isDirectory: function () { return directory; }, isFile: function () { return file; } }; },
  readFileSync: function (p) { var f = FILES[norm(p)]; if (f === undefined) throw new Error('ENOENT: no such file ' + p); return f; },
  writeFileSync: function (p, d) { if (typeof p === 'number') return writeDescriptor(p, d); return writeVirtualFile(p, d); },
  openSync: function (p, flags) { return openVirtualFile(p, flags); },
  fsyncSync: function (fd) { if (!fileDescriptors[fd]) throw new Error('EBADF: bad file descriptor'); return undefined; },
  closeSync: function (fd) { if (!fileDescriptors[fd]) throw new Error('EBADF: bad file descriptor'); delete fileDescriptors[fd]; return undefined; },
  renameSync: function (from, to) { renameVirtualFile(from, to); },
  unlinkSync: function (p) { unlinkVirtualFile(p); }
};
fsMod.promises = {
  readdir: async function (p, options) { return fsMod.readdirSync(p, options); },
  readFile: async function (p) { return fsMod.readFileSync(p); },
  writeFile: async function (p, d) { writeVirtualFile(p, d); },
  rename: async function (from, to) { renameVirtualFile(from, to); },
  unlink: async function (p) { unlinkVirtualFile(p); },
  mkdir: async function (p, options) { return fsMod.mkdirSync(p, options); },
  stat: async function (p) { return fsMod.statSync(p); },
  open: async function (p, flags) {
    var fd = openVirtualFile(p, flags);
    var closed = false;
    return {
      writeFile: async function (data) { if (closed) throw new Error('EBADF: file handle is closed'); writeDescriptor(fd, data); },
      sync: async function () { if (closed) throw new Error('EBADF: file handle is closed'); },
      close: async function () { if (!closed) { closed = true; delete fileDescriptors[fd]; } }
    };
  }
};
function esm(code) {
  return code
    .replace(/^\s*import\s+\*\s+as\s+(\w+)\s+from\s+(['"][^'"]+['"]);?/gm, 'const $1 = require($2);')
    .replace(/^\s*import\s+(\w+)\s*,\s*\{([^}]*)\}\s*from\s+(['"][^'"]+['"]);?/gm, function (_, d, n, m) { return 'const ' + d + ' = __def(require(' + m + ')); const {' + n.replace(/\s+as\s+/g, ': ') + '} = require(' + m + ');'; })
    .replace(/^\s*import\s+\{([^}]*)\}\s*from\s+(['"][^'"]+['"]);?/gm, function (_, n, m) { return 'const {' + n.replace(/\s+as\s+/g, ': ') + '} = require(' + m + ');'; })
    .replace(/^\s*import\s+(\w+)\s+from\s+(['"][^'"]+['"]);?/gm, 'const $1 = __def(require($2));')
    .replace(/^\s*import\s+(['"][^'"]+['"]);?/gm, 'require($1);')
    .replace(/^\s*export\s+default\s+/gm, 'module.exports = ')
    .replace(/^\s*export\s+(const|let|var)\s+(\w+)/gm, '$1 $2 = exports.$2')
    .replace(/^\s*export\s+((async\s+)?function\s+(\w+))/gm, 'exports.$3 = $3; $1');
}
function load(path) {
  if (MODULES[path]) return MODULES[path].exports;
  var module = { exports: {} }; MODULES[path] = module;
  var code = FILES[path];
  if (/\.json$/.test(path)) return (module.exports = JSON.parse(code));
  var dir = '/' + path.split('/').slice(0, -1).join('/');
  var wrapped = esm(code);
  // top-level await support
  var isAsync = /^(const|let|var)?[^\n{]*\bawait\b/m.test(wrapped);
  var F = isAsync ? (async function () {}).constructor : Function;
  var fn = new F('module', 'exports', 'require', '__dirname', '__filename', '__def', wrapped + '\n//# sourceURL=' + path);
  var localRequire = function (n) { return requireFrom(dir, n); };
  localRequire.cache = MODULES;
  localRequire.resolve = function (n) {
    if (n === 'discord.js' || n === 'path' || n === 'node:path' || n === 'fs' || n === 'node:fs' || n === 'events' || n === 'node:events' || n === 'dotenv' || n === 'dotenv/config' || n === 'crypto' || n === 'node:crypto' || n === 'express' || n === '@napi-rs/canvas' || n === 'groq-sdk') return n;
    if (typeof n === 'string' && (n[0] === '.' || n[0] === '/')) {
      var base = norm(n[0] === '/' ? n : dir + '/' + n);
      var hit = [base, base + '.js', base + '.mjs', base + '.cjs', base + '.json', base + '/index.js'].find(function (c) { return FILES[c] !== undefined; });
      if (hit) return hit;
    }
    throw new Error("Cannot find module '" + n + "'");
  };
  var r = fn(module, module.exports, localRequire, dir, '/' + path, function (m) { return m && m.default !== undefined ? m.default : m; });
  if (r && r.then) r.then(null, fail);
  return module.exports;
}
var ADAPTER_WARNINGS = {};
function adapterWarn(key, message) {
  if (ADAPTER_WARNINGS[key]) return;
  ADAPTER_WARNINGS[key] = true;
  warn(message);
}
// Narrow deterministic adapters for common bot dependencies. No adapter opens a socket.
var cryptoShim = {
  timingSafeEqual: function (a, b) {
    if (a == null || b == null || a.length !== b.length) throw new TypeError('Input buffers must have the same byte length');
    var diff = 0;
    for (var i = 0; i < a.length; i++) {
      var x = typeof a === 'string' ? a.charCodeAt(i) : Number(a[i]) || 0;
      var y = typeof b === 'string' ? b.charCodeAt(i) : Number(b[i]) || 0;
      diff |= x ^ y;
    }
    return diff === 0;
  }
};
function expressShim() {
  adapterWarn('express', 'Offline adapter: Express routes are registered only; no HTTP listener or webhook requests are executed.');
  var app = { _routes: [], use: function () { return this; } };
  ['get', 'post', 'put', 'patch', 'delete'].forEach(function (method) {
    app[method] = function (route, handler) { this._routes.push({ method: method.toUpperCase(), route: route, handler: handler }); return this; };
  });
  app.listen = function (port, host, cb) {
    if (typeof host === 'function') cb = host;
    if (typeof cb === 'function') cb();
    return { on: function () { return this; }, close: function (done) { if (done) done(); } };
  };
  return app;
}
expressShim.json = function () { return function (_req, _res, next) { if (next) next(); }; };
var canvasShim = {
  createCanvas: function (width, height) {
    adapterWarn('canvas', 'Offline adapter: Canvas calls are no-ops and generated image bytes are placeholders; visual/image output is not validated.');
    var ctx = new Proxy({}, {
      get: function (_t, p) {
        if (p === 'createLinearGradient' || p === 'createRadialGradient') return function () { return { addColorStop: function () {} }; };
        if (p === 'measureText') return function (value) { return { width: String(value).length * 8 }; };
        if (p === 'getImageData') return function () { return { data: new Uint8ClampedArray(4) }; };
        return function () {};
      },
      set: function () { return true; }
    });
    return { width: width, height: height, getContext: function () { return ctx; }, toBuffer: function () { return new Uint8Array(0); } };
  },
  loadImage: async function () {
    adapterWarn('canvas', 'Offline adapter: Canvas calls are no-ops and generated image bytes are placeholders; visual/image output is not validated.');
    return { width: 1, height: 1, naturalWidth: 1, naturalHeight: 1 };
  }
};
class AttachmentBuilder {
  constructor(attachment, options) { options = options || {}; this.attachment = attachment; this.name = options.name; this.description = options.description; }
  setFile(value) { this.attachment = value; return this; }
  setName(value) { this.name = value; return this; }
  setDescription(value) { this.description = value; return this; }
  toJSON() { return { name: this.name, description: this.description, attachment: typeof this.attachment === 'string' ? this.attachment : '[simulated binary attachment]' }; }
}
class GroqShim {
  constructor() { this.chat = { completions: { create: async function () { throw new Error('Live Groq requests are disabled in Bot Lab.'); } } }; }
}

var LIB;
function requireFrom(dir, n) {
  if (n === 'discord.js') return LIB;
  if (n === 'path' || n === 'node:path') return pathMod;
  if (n === 'fs' || n === 'node:fs') return fsMod;
  if (n === 'dotenv') return { config: function () { return { parsed: {} }; } };
  if (n === 'dotenv/config') return {};
  if (n === 'events' || n === 'node:events') return Object.assign(EventEmitter, { EventEmitter: EventEmitter });
  if (n === 'crypto' || n === 'node:crypto') { adapterWarn('crypto', 'Offline adapter: only timingSafeEqual is emulated; cryptographic security properties are not tested.'); return cryptoShim; }
  if (n === 'express') return expressShim;
  if (n === '@napi-rs/canvas') return canvasShim;
  if (n === 'groq-sdk') { adapterWarn('groq', 'Offline adapter: Groq SDK requests are blocked; AI-provider responses are not live.'); return GroqShim; }
  if (n[0] === '.' || n[0] === '/') {
    var base = norm(n[0] === '/' ? n : dir + '/' + n);
    var hit = [base, base + '.js', base + '.mjs', base + '.cjs', base + '.json', base + '/index.js'].find(function (c) { return FILES[c] !== undefined; });
    if (!hit) throw new Error("Cannot find module '" + n + "'");
    return load(hit);
  }
  throw new Error("Module '" + n + "' is not available in the simulator. Supported: discord.js, path, fs (virtual), events, dotenv, and your own files.");
}

function registerCommands(list) { S.commands = [].concat(list).map(function (c) { var j = JSON.parse(JSON.stringify(bits(c))); if (!j.name || !/^[\w-]{1,32}$/.test(j.name) && !(j.type > 1)) throw DiscordError('Invalid Form Body: command name "' + j.name + '" is invalid', 50035); if ((!j.type || j.type === 1) && (j.name !== j.name.toLowerCase() || !j.description)) throw DiscordError('Invalid Form Body: slash command "' + j.name + '" needs a lowercase name and a description', 50035); j.id = id(); return j; }); return S.commands; }

function makeLib() {
  var cmdApi = { set: async function (l) { registerCommands(l); return new Collection(S.commands.map(function (c) { return [c.id, c]; })); }, create: async function (c) { var old = S.commands; registerCommands(c); S.commands = old.filter(function (x) { return x.name !== S.commands[0].name; }).concat(S.commands); return c; }, fetch: async function () { return new Collection(S.commands.map(function (c) { return [c.id, c]; })); } };
  class Client extends EventEmitter {
    constructor(o) {
      super(); if (client) throw new Error('Only one Client is supported');
      if (!o || o.intents === undefined) throw new TypeError('ClientMissingIntents: Valid intents must be provided for the Client');
      this.intents = [].concat(o.intents).reduce(function (a, i) { return a | Number(typeof i === 'string' ? Intents[i] : i); }, 0);
      this.options = o; client = this; this.commands = undefined; delete this.commands;
      this.user = new User({ id: '999', username: S.botName, bot: true }); this.user.setActivity = function () {}; this.user.setPresence = function () {}; this.user.setStatus = function () {};
      this.application = { id: '999', commands: cmdApi }; this.ws = { ping: 42 }; this.uptime = 0; this.readyAt = new Date(); this.rest = { setToken: function () { return this; } };
      this.guilds = { cache: new Collection([[guild.id, guild]]), fetch: async function () { return guild; } };
      this.channels = { cache: channels, fetch: async function (i) { var c = channels.get(i); if (!c) throw DiscordError('Unknown Channel', 10003); return c; } };
      this.users = { cache: { get: function (i) { var m = members.get(i); return m && m.user; } }, fetch: async function (i) { var m = members.get(i); if (!m) throw DiscordError('Unknown User', 10013); return m.user; } };
      members.set('999', new Member(this.user, ['Bot']));
    }
    isReady() { return !!this._ready; }
    async login() { this._login = true; return __fake.login; }
    async destroy() {}
  }
  class REST { setToken() { return this; } async put(route, o) { if (/commands$/.test(route)) return registerCommands((o && o.body) || []); throw new Error('REST route not simulated: ' + route); } async post(route) { throw new Error('REST route not simulated: ' + route); } async get(route) { if (/commands$/.test(route)) return S.commands; throw new Error('REST route not simulated: ' + route); } }
  var lib = { Client: Client, REST: REST, Routes: { applicationCommands: function (a) { return '/applications/' + a + '/commands'; }, applicationGuildCommands: function (a, g) { return '/applications/' + a + '/guilds/' + g + '/commands'; } },
    GatewayIntentBits: Intents, IntentsBitField: { Flags: Intents }, Partials: enumOf({ User: 0, Channel: 1, GuildMember: 2, Message: 3, Reaction: 4 }),
    Events: { ClientReady: 'clientReady', MessageCreate: 'messageCreate', InteractionCreate: 'interactionCreate', GuildMemberAdd: 'guildMemberAdd', GuildMemberRemove: 'guildMemberRemove', MessageReactionAdd: 'messageReactionAdd', GuildCreate: 'guildCreate', Error: 'error', Warn: 'warn' },
    Collection: Collection, PermissionsBitField: PermissionsBitField, PermissionFlagsBits: Flags, MessageFlags: MessageFlags, Colors: Colors, AttachmentBuilder: AttachmentBuilder,
    EmbedBuilder: EmbedBuilder, ActionRowBuilder: ActionRowBuilder, ButtonBuilder: ButtonBuilder, ButtonStyle: enumOf({ Primary: 1, Secondary: 2, Success: 3, Danger: 4, Link: 5 }),
    StringSelectMenuBuilder: select(3), UserSelectMenuBuilder: select(5), RoleSelectMenuBuilder: select(6), ChannelSelectMenuBuilder: select(8), StringSelectMenuOptionBuilder: OptionBuilder,
    ModalBuilder: ModalBuilder, TextInputBuilder: TextInputBuilder, LabelBuilder: LabelBuilder, TextInputStyle: enumOf({ Short: 1, Paragraph: 2 }),
    TextDisplayBuilder: TextDisplayBuilder, SeparatorBuilder: SeparatorBuilder, SectionBuilder: SectionBuilder, ContainerBuilder: ContainerBuilder, SeparatorSpacingSize: enumOf({ Small: 1, Large: 2 }),
    SlashCommandBuilder: SlashCommandBuilder, SlashCommandSubcommandBuilder: SlashCommandBuilder, ContextMenuCommandBuilder: class extends SlashCommandBuilder { setType(t) { return this.set('type', t); } }, ApplicationCommandType: enumOf({ ChatInput: 1, User: 2, Message: 3 }), ApplicationCommandOptionType: enumOf(Object.assign({}, OPT)),
    ChannelType: enumOf({ GuildText: 0, DM: 1, GuildVoice: 2, GuildCategory: 4, GuildAnnouncement: 5, PublicThread: 11, PrivateThread: 12, GuildForum: 15 }), ComponentType: enumOf({ ActionRow: 1, Button: 2, StringSelect: 3, TextInput: 4, UserSelect: 5, RoleSelect: 6, ChannelSelect: 8 }),
    ActivityType: enumOf({ Playing: 0, Streaming: 1, Listening: 2, Watching: 3, Custom: 4, Competing: 5 }), AuditLogEvent: enumOf({ ChannelCreate: 10, ChannelDelete: 12, MemberKick: 20, MemberBanAdd: 22, MemberRoleUpdate: 25, MessageDelete: 72, MessageUpdate: 73 }), InteractionType: enumOf({ Ping: 1, ApplicationCommand: 2, MessageComponent: 3, ApplicationCommandAutocomplete: 4, ModalSubmit: 5 }),
    userMention: function (i) { return '<@' + i + '>'; }, channelMention: function (i) { return '<#' + i + '>'; }, roleMention: function (i) { return '<@&' + i + '>'; }, bold: function (s) { return '**' + s + '**'; }, italic: function (s) { return '*' + s + '*'; }, codeBlock: function (l, c) { return c === undefined ? '```\n' + l + '\n```' : '```' + l + '\n' + c + '\n```'; }, inlineCode: function (s) { return '`' + s + '`'; }, time: function (d, s) { return '<t:' + Math.floor((d ? +new Date(d) : Date.now()) / 1000) + (s ? ':' + s : '') + '>'; } };
  return new Proxy(lib, { get: function (t, k) { if (k in t || typeof k !== 'string' || k === '__esModule' || k === 'default' || k === 'then') return t[k]; throw new Error('discord.js "' + k + '" is not supported by the simulator yet'); } });
}

// ---------- run control ----------
globalThis.__boot = function (json) {
  var input = JSON.parse(json); var st = input.settings || {};
  FILES = {}; Object.keys(input.files).forEach(function (k) { FILES[norm(k)] = String(input.files[k]); });
  S = { botName: st.botName || 'TestBot', messages: [], commands: [], logs: [], errors: [], warnings: [], events: [], modal: null, autocomplete: null };
  globalThis.process = { env: Object.assign({}, __fake.env, st.env || {}), on: function () {}, once: function () {}, exit: function () { throw new Error('process.exit was called'); }, uptime: function () { return clock / 1000; }, memoryUsage: function () { return { heapUsed: 1048576, rss: 1048576 }; }, cwd: function () { return '/'; }, version: 'v22.0.0' };
  roles.set('1', new Role({ id: '1', name: '@everyone', position: 0, permissions: ['ViewChannel', 'SendMessages', 'ReadMessageHistory', 'AddReactions', 'UseApplicationCommands'] }));
  [['Member', 1, []], ['Moderator', 5, ['KickMembers', 'ModerateMembers', 'ManageMessages', 'ManageChannels', 'ManageNicknames']], ['Bot', 8, st.botPermissions || ['KickMembers', 'BanMembers', 'ModerateMembers', 'ManageMessages', 'ManageChannels', 'ManageRoles', 'ManageNicknames', 'EmbedLinks']], ['Admin', 10, ['Administrator']]].concat((st.roles || []).map(function (r) { return [r, 2, []]; })).forEach(function (r) { var role = new Role({ id: id(), name: r[0], position: r[1], permissions: r[2] }); roles.set(role.id, role); });
  guild = { id: '1', name: st.guildName || 'Test Server', ownerId: '100', available: true };
  guild.channels = { cache: channels, fetch: async function (i) { return i ? channels.get(i) : channels; }, create: async function (o) { botNeeds('ManageChannels'); var name = str(typeof o === 'string' ? o : o.name, 100, 'channel name'); if (!name) throw DiscordError('Invalid Form Body: channel name is required', 50035); var c = addChannel(name.toLowerCase().replace(/\s+/g, '-'), o.type); c.parentId = o.parent && (o.parent.id || o.parent); event('channel', 'Created #' + c.name); return c; } };
  guild.roles = { cache: roles, everyone: roles.get('1'), fetch: async function (i) { return i ? roles.get(i) : roles; }, create: async function (o) { botNeeds('ManageRoles'); var r = new Role({ id: id(), name: (o && o.name) || 'new role', position: 1, permissions: o && o.permissions ? new PermissionsBitField(o.permissions).list : [] }); roles.set(r.id, r); event('role', 'Created role ' + r.name); return r; } };
  guild.members = { cache: members, get me() { return botMember(); }, fetchMe: async function () { return botMember(); }, fetch: async function (i) { if (!i) return members; var m = members.get((i && i.user) || i); if (!m) throw DiscordError('Unknown Member', 10007); return m; }, ban: async function (u, o) { var m = members.get(u.id || u); if (!m) throw DiscordError('Unknown User', 10013); return m.ban(o); }, kick: async function (u, r) { var m = members.get(u.id || u); if (!m) throw DiscordError('Unknown Member', 10007); return m.kick(r); } };
  guild.iconURL = function () { return null; };
  Object.defineProperty(guild, 'memberCount', { get: function () { return members.size; } });
  ['general', 'bot-commands', 'moderation-log'].concat(st.channels || []).forEach(function (n) { if (!channels.find(function (c) { return c.name === n; })) addChannel(n, 0); });
  [['owner', ['Admin']], ['admin', ['Admin']], ['mod', ['Moderator', 'Member']], ['alice', ['Member']], ['bob', ['Member']]].forEach(function (u, i) { var user = new User({ id: String(100 + i), username: u[0] }); users[u[0]] = user; members.set(user.id, new Member(user, u[1])); });
  actionQueue = (input.actions || []).map(function (a, i) { return { a: a, index: i }; });
  LIB = makeLib();
  var main = ['index.js', 'bot.js', 'main.js', 'src/index.js', 'src/bot.js', 'index.mjs'].find(function (f) { return FILES[f] !== undefined; }) || Object.keys(FILES).find(function (f) { return /\.(m|c)?js$/.test(f); });
  if (!main) { err('No JavaScript entry file. Add index.js'); actionQueue = []; return; }
  phase = 'boot';
  try { load(main); } catch (e) { fail(e); actionQueue = []; phase = 'done'; }
};

function fireDue(limit) {
  var next = null; timers.forEach(function (t) { if (t.at <= limit && (!next || t.at < next.at || (t.at === next.at && t.id < next.id))) next = t; });
  if (!next) return false;
  clock = Math.max(clock, next.at);
  if (next.every) next.at = clock + next.every; else timers = timers.filter(function (t) { return t !== next; });
  try { var r = next.fn.apply(null, next.args); if (r && r.then) r.then(null, fail); } catch (e) { fail(e); }
  return true;
}
var readyFired = false, fired = 0;
function finishAction() {
  var it = current.interaction;
  if (it) {
    if (!it._acked && it.kind !== 'autocomplete') { err('This interaction failed: the bot never replied, deferred or showed a modal'); }
    else if (it.kind === 'autocomplete' && !it._acked) err('Autocomplete was never answered with respond()');
    else if (it._msg && it._msg._rec.thinking) err('The reply is stuck on "thinking…": deferReply() was called but editReply()/followUp() never ran');
    else if (it.kind !== 'autocomplete' && it.deferred && !it.replied && it.kind === 'slash') err('Deferred but never answered');
    if (S.modal && it._msg === undefined) S.modal.message = it.message;
  }
  current = null;
}
globalThis.__step = function () {
  if (phase === 'done') return false;
  if (phase === 'boot') {
    if (!client) { if (fireDue(5000) && fired++ < 100) return true; err('No discord.js Client was created'); phase = 'done'; return false; }
    if (!readyFired) { if (!client._login) { if (fireDue(5000) && fired++ < 100) return true; err('client.login() was never called, so the bot never came online'); phase = 'done'; return false; } readyFired = true; client._ready = true; current = { index: -1, until: 3000 }; fired = 0; client.emit('clientReady', client); return true; }
    if (fired++ < 50 && fireDue(current.until)) return true;
    current = null; phase = 'actions'; return true;
  }
  if (current) {
    if (fired++ < 100 && fireDue(current.until)) return true;
    clock = Math.max(clock, current.waitUntil || clock); finishAction(); return true;
  }
  var n = actionQueue.shift(); if (!n) { phase = 'done'; return false; }
  current = { index: n.index, until: clock + 15000 }; fired = 0; S.autocomplete = null;
  try { var r = dispatch(n.a); current.interaction = r.interaction; if (r.until) { current.until = r.until; current.waitUntil = r.until; } } catch (e) { err(e.message); }
  clock += 1;
  return true;
};
globalThis.__result = function () {
  var out = S.modal ? Object.assign({}, S.modal, { message: undefined }) : null;
  return JSON.stringify({
    ok: S.errors.length === 0, botName: S.botName, guildName: guild.name, messages: S.messages, commands: S.commands, modal: out, autocomplete: S.autocomplete,
    channels: channels.map(function (c) { return { id: c.id, name: c.name, type: c.type }; }),
    roles: roles.map(function (r) { return { id: r.id, name: r.name, position: r.position, permissions: r.permissions.list }; }),
    members: members.map(function (m) { return { id: m.id, name: m.user.username, bot: m.user.bot, roles: m.roles.cache.map(function (r) { return r.name; }).filter(function (x) { return x !== '@everyone'; }) }; }),
    events: S.events, logs: S.logs, errors: S.errors, warnings: S.warnings
  });
};
})();
