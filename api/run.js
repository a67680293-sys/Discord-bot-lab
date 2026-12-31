const { run, runTests } = require('../lib/engine');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const out = body.tests ? await runTests(body.files, body.tests, body.settings) : await run(body);
    res.status(200).json(out);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
};
