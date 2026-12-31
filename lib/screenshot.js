// Draws the chat as a PNG on the server. It is an approximation of the web view, not a browser capture.
const fs = require('fs');
const satori = require('satori').default || require('satori');
const { Resvg, initWasm } = require('@resvg/resvg-wasm');

let ready, fonts;
async function init() {
  ready ||= initWasm(fs.readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm')));
  await ready;
  fonts ||= [400, 700].map((weight) => ({ name: 'Inter', weight, style: 'normal', data: fs.readFileSync(require.resolve(`@fontsource/inter/files/inter-latin-${weight}-normal.woff`)) }));
}
const h = (style, ...children) => {
  const kids = children.flat().filter((c) => c !== null && c !== undefined && c !== false && c !== '');
  return { type: 'div', props: { style: { display: 'flex', ...style }, children: kids.length === 1 ? kids[0] : kids } };
};
const clean = (s, max = 600) => String(s ?? '').replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '□').replace(/\*\*|__|`/g, '').slice(0, max);
const text = (s, style = {}) => h({ whiteSpace: 'pre-wrap', wordBreak: 'break-word', ...style }, clean(s));
const BTN = { 1: '#5865f2', 2: '#4e5058', 3: '#248046', 4: '#da373c', 5: '#4e5058' };
const hex = (n) => '#' + (n || 0x4e5058).toString(16).padStart(6, '0');

function component(c) {
  if (c.type === 1) return h({ gap: 8, marginTop: 6, flexWrap: 'wrap' }, (c.components || []).map(component));
  if (c.type === 2) return h({ background: BTN[c.style] || BTN[2], borderRadius: 8, padding: '7px 16px', fontWeight: 700, opacity: c.disabled ? 0.5 : 1 }, clean(c.label || '□'));
  if ([3, 5, 6, 7, 8].includes(c.type)) return h({ background: '#1e1f22', borderRadius: 8, padding: '9px 12px', width: 360, color: '#949ba4' }, clean(c.placeholder || 'Make a selection') + '  v');
  if (c.type === 10) return text(c.content);
  if (c.type === 14) return h({ height: 1, background: '#4e5058', margin: '8px 0', width: '100%' });
  if (c.type === 9) return h({ justifyContent: 'space-between', gap: 12 }, h({ flexDirection: 'column', flex: 1 }, (c.components || []).map(component)), c.accessory && c.accessory.type === 2 ? component(c.accessory) : null);
  if (c.type === 17) return h({ flexDirection: 'column', background: '#393a41', borderRadius: 8, padding: 12, borderLeft: `4px solid ${hex(c.accent_color)}` }, (c.components || []).map(component));
  return null;
}
const embed = (e) => h({ flexDirection: 'column', background: '#2b2d31', borderLeft: `4px solid ${hex(e.color)}`, borderRadius: 6, padding: 12, marginTop: 6, maxWidth: 520, gap: 4 },
  e.author ? text(e.author.name, { fontSize: 13 }) : null,
  e.title ? text(e.title, { fontWeight: 700, fontSize: 16 }) : null,
  e.description ? text(e.description) : null,
  (e.fields || []).slice(0, 10).map((f) => h({ flexDirection: 'column' }, text(f.name, { fontWeight: 700 }), text(f.value))),
  e.footer ? text(e.footer.text, { fontSize: 12, color: '#949ba4' }) : null);

async function screenshot(result, { width = 800, channel } = {}) {
  await init();
  const name = channel || (result.messages.filter((m) => !m.deleted).pop() || {}).channel || 'general';
  const names = (k, id) => { const x = ((k === '#' ? result.channels : k === '@&' ? result.roles : result.members) || []).find((v) => v.id === id); return (k === '#' ? '#' : '@') + (x ? x.name : 'unknown'); };
  const resolve = (v) => String(v || '').replace(/<(#|@&|@!?)(\d+)>/g, (_, k, id) => names(k, id));
  result = JSON.parse(JSON.stringify(result), (k, v) => (typeof v === 'string' ? resolve(v) : v));
  const list = result.messages.filter((m) => !m.deleted && m.channel === name).slice(-12);
  const rows = list.map((m) => h({ gap: 12, padding: '8px 16px', background: m.ephemeral ? '#383a50' : 'transparent' },
    h({ width: 40, height: 40, borderRadius: 20, background: m.bot ? '#5865f2' : '#3ba55d', alignItems: 'center', justifyContent: 'center', fontWeight: 700, flexShrink: 0 }, clean(m.author[0]).toUpperCase()),
    h({ flexDirection: 'column', flex: 1, minWidth: 0 },
      h({ gap: 6, alignItems: 'center' }, h({ fontWeight: 700 }, clean(m.author)), m.bot ? h({ background: '#5865f2', fontSize: 10, padding: '1px 5px', borderRadius: 4 }, 'APP') : null),
      m.content ? text(m.content) : null,
      (m.embeds || []).map(embed),
      (m.components || []).map(component),
      m.ephemeral ? text(`Only ${m.visibleTo} can see this`, { fontSize: 12, color: '#949ba4' }) : null)));
  const errors = result.errors.slice(0, 5).map((e) => text(e.message, { background: '#4a2528', color: '#ffb3b8', padding: 8, margin: '4px 16px', borderRadius: 6 }));
  const tree = h({ flexDirection: 'column', width: '100%', background: '#313338', color: '#dbdee1', fontFamily: 'Inter', fontSize: 15, paddingBottom: 16 },
    h({ padding: '12px 16px', borderBottom: '1px solid #232428', fontWeight: 700, justifyContent: 'space-between' }, '# ' + clean(name), h({ color: '#f0b232', fontSize: 12 }, 'SIMULATED')),
    rows.length ? rows : text('No messages in this channel.', { padding: 16 }), errors);
  const svg = await satori(tree, { width, fonts });
  return Buffer.from(new Resvg(svg).render().asPng());
}
module.exports = { screenshot };
