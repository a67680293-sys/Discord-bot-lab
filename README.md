# Bot Lab — Discord bot simulator for ChatGPT

Runs Discord.js-style bot code in a QuickJS sandbox against a fake Discord server. No real token and no real Discord connection.

- Web app: https://discord-bot-lab-simulator.vercel.app/
- MCP endpoint: `/api/mcp` (tools: `get_lab_guide`, `validate_bot_files`, `run_bot`, `run_tests`, `compare_bot_runs`, `screenshot_bot`, `open_bot_lab`)
- Health: https://discord-bot-lab-simulator.vercel.app/api/health
- ChatGPT operating guide: [CHATGPT_GUIDE.md](CHATGPT_GUIDE.md)
- Progress and known gaps: [PROGRESS.md](PROGRESS.md)
- UI/editor research notes: [docs/RESEARCH.md](docs/RESEARCH.md)

## Run tests

```sh
npm install
npm test
```

The test suite includes the built-in demo regression scenarios and input-validation checks. It has not yet been executed in a clean Node 22 environment in this session.

## Limits and safety

Discord.js APIs are mocked; common v14-style features are covered, not all of them. No voice, Python, databases, arbitrary npm packages, external network calls, or real Discord API access. Screenshots are server-side chat renderings, not browser captures. A passing simulation does not prove a bot works on real Discord. Never add a real bot token or other credential to the workspace.

The simulator and MCP endpoints are currently unauthenticated; treat them as public and do not submit private bot code or secrets.
