module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ ok: true, service: 'discord-bot-lab', version: '2.0.0', mode: 'simulated', runsBotCode: 'discord.js (CommonJS) in a QuickJS sandbox', realDiscordConnected: false });
};
