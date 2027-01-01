# Bot Lab — Discord bot simulator for ChatGPT

Runs Discord.js-style bot code in a QuickJS sandbox against a fake Discord server. No real token and no real Discord connection.

- Web app: https://discord-bot-lab-simulator.vercel.app/
- MCP endpoint: `/api/mcp` (tools include `get_lab_guide`, `validate_bot_files`, `run_bot`, `run_tests`, `compare_bot_runs`, `analyze_bot_project`, `build_project_context`, `inspect_command`, `trace_command_execution`, `find_related_files`, `get_dependency_graph`, `audit_bot_project`, `benchmark_bot`, `screenshot_bot`, `open_bot_lab`)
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


## Repository Brain and AI tools

The MCP endpoint exposes:
- `analyze_bot_project`: static file, symbol, import, event, command, test and heuristic finding index.
- `build_project_context`: a bounded, query-ranked context pack for an AI debugging request, with credential-file exclusion and sensitive-line redaction.
- `audit_bot_project`: static analysis plus isolated startup validation and optional custom tests.
- `benchmark_bot`: repeated bounded simulator timing. Results include QuickJS startup and simulator overhead, not real Discord latency.

The MCP endpoint also rejects requests above 360 KB and batches with more than three messages. The execution engine rejects unsafe file paths, non-string contents and more than 200 files. These guardrails do not replace platform-side abuse prevention.

## Verification

Run `npm install` and `npm test` under Node.js 22. Workflow creation was attempted through both the GitHub connector and MewCP; GitHub rejected the writes (403 / 404), so no active CI workflow or green CI run is claimed. Run `npm install --no-audit --no-fund && npm test` manually under Node.js 22 when possible. A passing simulation is not proof of real Discord compatibility. Latest hosted Bot Lab probe ran 15 Thuku command scenarios with 15/15 assertions passing, plus a successful simulated economy transfer; see `PROGRESS.md` for exact coverage and exclusions.


## Studio pages

- **Commands** — heuristic slash-command discovery, source file/line references, filtering, and a starter command-file generator.
- **Preview** — Discord-like embed editor with title, description, color, footer, field, inline layout, emoji-rich component examples, and copyable message JSON.
- **API Lab** — separates deterministic offline fixtures from fixed allow-listed live GET checks; no arbitrary URL input.
- **Coverage** — maps detected registrations to source files and test references. It is a heuristic map, not instrumented line/branch coverage.
- **Release** — a verification checklist that explicitly leaves real Discord integration unverified until tested against an authorized staging guild.

All preview and discovery behavior is either local UI or heuristic source analysis. The studio does not send messages to Discord, and the simulator does not connect to a real Discord server.


## Discord API compatibility lab

The Studio's **Discord API** tab runs a partial REST v10 adapter at POST /api/discord-emulator and can optionally proxy REST calls to a separately hosted MIT [discord-test-server](https://github.com/anatolyben/discord-test-server). Upstream mode is server-side configured and protected by a browser-session proxy key. The test server's Gateway WebSocket must be reached directly on its persistent host; Vercel does not proxy it. See [docs/DISCORD_API_EMULATOR.md](docs/DISCORD_API_EMULATOR.md).


### Discord API integration modes
The Discord API page supports a built-in partial REST v10 simulator and an optional server-side bridge to MIT discord-test-server. It is inactive until DISCORD_TEST_SERVER_URL, DISCORD_TEST_SERVER_TOKEN and DISCORD_TEST_SERVER_PROXY_KEY are set in Vercel. It never reads the external URL/token from the browser and does not proxy Gateway WebSockets. See [docs/DISCORD_API_EMULATOR.md](docs/DISCORD_API_EMULATOR.md).
