# Bot Lab — Discord bot simulator for ChatGPT

Runs discord.js bot code in a QuickJS sandbox against a fake Discord server. No real token, no Discord connection.

- Web app: `/`
- MCP server for ChatGPT: `/api/mcp` (tools: get_lab_guide, run_bot, run_tests, screenshot_bot, open_bot_lab)
- Health: `/api/health`

## Limits
discord.js only (no Python, voice, databases, other npm packages or outside APIs). Common v14 features are covered, not all of them.
Screenshots are a server drawing of the chat, not a browser capture. A pass here does not prove it works on real Discord.

## Run tests
`npm install && node --test test/*.test.js`

The MCP endpoint and /api/run are public and have no sign-in.
