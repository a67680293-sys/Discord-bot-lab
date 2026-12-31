# Bot Lab Progress

Last updated: 2026-12-31

## Project intent
A ChatGPT-first Discord.js bot simulator with a Discord-inspired interface, isolated bot-code execution, scenario tests, readable logs, and an MCP control surface. All Discord behavior is simulated; no real Discord connection is made.

## Current verified baseline
- Vercel production deployment reports READY.
- `/api/health` responds with `ok: true`, version `2.0.0`, mode `simulated`, and runtime `discord.js (CommonJS) in a QuickJS sandbox`.
- `/api/run` rejects GET with HTTP 405 and asks for POST.
- `/api/mcp` rejects GET with HTTP 405 and indicates JSON-RPC POST is required.
- The live UI contains a server rail, channel sidebar, simulated chat, member panel, code panel, tests panel, logs panel, light/dark theme toggle, slash-command suggestions, modal UI, embeds, reactions, select components, and a copy-report control.
- The frontend calls the run API with files, actions, and settings; in MCP widget mode it calls the `run_bot` or `run_tests` tools and can send an `ui/update-model-context` notification.

## Known gaps / risks to validate
- The code editor is a plain textarea rather than a full syntax-highlighted editor.
- Exact Discord parity is not achievable and should not be claimed. Use Discord-inspired layout and interaction patterns while retaining original branding and respecting Discord's IP.
- Some component types and API behaviors may be approximations; verify each against runtime code and tests.
- The advertised screenshot is a server-side rendering of chat, not a browser screenshot.
- A reachable MCP endpoint is not, by itself, proof that the current ChatGPT account has connected the server as a native tool or MCP App.
- Public unauthenticated run/MCP endpoints require abuse and resource-limit review before exposing them more broadly.
- Do not assume the complete source has been reviewed unless each repository file has been read successfully.
- Do not claim browser console or mobile/desktop tests passed unless actually run.

## Next stages
### Stage 1 — Source integrity and repeatable QA
- Recover and inspect all source files.
- Add deterministic test fixtures for valid commands, invalid options, permission denial, repeated button clicks, modal submissions, timeouts, and malformed payloads.
- Ensure tests do not mutate the baseline state unless explicitly designed to do so.
- Add source editor syntax highlighting with a safe fallback.
- Add multi-file import/export, version snapshots/diff/restore, and a structured report.
- Add automated layout checks and browser screenshots where supported.

### Stage 2 — ChatGPT control
- Verify MCP tool discovery and the actual connected-client behavior.
- Make all tool results include structured messages, state changes, logs, errors, and test results.
- Add safe, explicit tools for reading/editing files, running tests, inspecting messages, and opening the simulator.
- Ensure model context receives the final bot output and relevant logs after each action.

### Stage 3 — Runtime coverage
- Add documented Discord.js mock support incrementally, with tests for each supported API.
- Explicitly reject unsupported APIs with actionable errors.
- Keep voice, external network, arbitrary host execution, and real Discord credentials unsupported unless a separately reviewed secure design is implemented.

## Change log
- 2026-12-31: Audited live UI and health endpoint; added this progress tracker and ChatGPT operating guide.
