# Bot Lab Progress

Last updated: 2027-01-01 — Stage 1B Repository Brain, MCP reliability, and Vercel deployment verification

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


## Latest implementation update — Stage 1A
- Added an AI Guide panel inside the existing Discord-inspired UI.
- Added workspace JSON import/export; imports validate paths and size and never auto-run code.
- Expanded the ChatGPT report with source files, actions, simulated messages, channels, roles, members, commands, logs, events, errors, warnings, and test results. Common credential-like lines are redacted.
- Made the top toolbar horizontally scrollable on narrow screens.
- Added MCP tools `validate_bot_files` and `compare_bot_runs` so ChatGPT can check startup and compare old/new bot behavior using the same simulated actions.
- Added `npm test`, a Node test suite, and corrected the scenario draft to match the runner's actual supported schema.
- Static JavaScript syntax check of the updated UI passed. The new Vercel production deployment returned READY, the live page returned HTTP 200, and `/api/health` returned HTTP 200.
- Runtime regression tests have **not** been executed in a clean Node 22 environment yet. Creating a GitHub Actions workflow was blocked by the connected GitHub integration's permission to write under `.github/workflows`; no workflow is claimed to be active.

## Remaining next steps
1. Run `npm test` in a clean Node 22 environment and fix any failures without weakening assertions.
2. Verify the new MCP tools through a real JSON-RPC `tools/list` and `tools/call` request, not just source inspection.
3. Browser-test AI Guide, workspace export/import, mobile toolbar scrolling, and report copy.
4. Add source editor syntax highlighting, version diff/restore, paste-multiple-files, and automated layout checks.

- Added a local JavaScript syntax-highlight layer, line-number gutter, Tab indentation, and a line-based diff view against the last executed version.
- Added a paste-multiple-files JSON workflow and ensured exported settings are restored on import.
- Fixed the ChatGPT widget bridge so startup runs, empty-action runs, ordinary runs, and test runs all send a fresh report to model context, not only runs with non-empty action lists.


## Latest implementation update — Stage 1B
- Added multi-file source upload for `.js` and `.json` files, including path and combined-size validation; imports do not auto-run.
- Added deterministic offline `fetch()` fixtures for the nekos.best neko endpoint, waifu.pics SFW neko endpoint, and Jikan random anime endpoint.
- Unknown hosts and non-GET methods are rejected in the sandbox. Fixture payloads use `mock-api.invalid` URLs so the UI does not imply live API responses.
- Added regression coverage for allowed API fixtures and blocked external hosts.
- Remaining: run the full Node test suite in a clean Node 22 environment, test the deployed MCP endpoint end-to-end, and browser-test multi-file upload on desktop/mobile.


## Latest implementation update — Stage 1C
- Added a live public API quick-check panel for nekos.best neko, waifu, and kitsune.
- Added a server-side provider allowlist: fixed GET URLs only, no arbitrary URL parameter, redirects blocked, five-second timeout, 500 KB response cap, and 30-second shared caching.
- Added tests for invalid provider rejection, non-GET rejection, and the fixed Neko URL behavior.
- Live API checks are separate from sandbox execution. Bot code remains network-isolated and uses deterministic fixtures so untrusted uploaded code cannot perform arbitrary outbound requests.


## Stage 1B — Repository Brain and MCP reliability
- Added `lib/analyzer.js`: bounded project indexing, symbol/import/event/command/test heuristics, unresolved relative-import findings, static risk hints, credential-file exclusion, sensitive-line redaction, and query-ranked context packs.
- Added MCP tools: `analyze_bot_project`, `build_project_context`, `audit_bot_project`, and `benchmark_bot`.
- Added request-size and JSON-RPC batch limits to the MCP endpoint.
- Tightened runtime input validation for file count, file path safety, string-only source, and byte limits.
- Added analyzer/MCP regression tests. GitHub Actions workflow creation remains blocked: the connected GitHub integration returned 403 when creating `.github/workflows/test.yml`; no CI workflow is active.
- Verification still required after CI runs: confirm workflow success, live MCP tools/list, browser interactions on mobile, and production behavior after Vercel finishes deploying.

## Latest verified deployment — 2027-01-01
- MewCP Vercel project: `discord-bot-lab-simulator` (`prj_rR6zCKOD9vnWyyRnMaLAYNEVfuNH`).
- Latest observed production deployment: `dpl_3dSYQTahGAdt9g4xfQNDDrcnfsxn`, commit `31174ab86c8ea3ce841f76a37e561ff7e26f2df2`, state `READY`.
- Deployment URL: https://discord-bot-lab-simulator-pwenc79np-thuku1.vercel.app
- MewCP HTTP checks: deployed UI returned `200 OK` and contained the Repository Brain panel, “Run audit + tests”, benchmark controls, editor undo/redo, checkpoints and context builder. `/api/health` returned `200 OK` with `mode: simulated`, QuickJS runtime and `realDiscordConnected: false`.
- The MCP endpoint's GET response was `405 Method Not Allowed`, as expected for this JSON-RPC endpoint; it instructs clients to send JSON-RPC with POST. The available MewCP Vercel fetch operation only performs GET, so live `tools/list` / `tools/call` POST verification is **not confirmed**.
- Vercel build events show a completed build and deployment. The only surfaced warning is intentional runtime selection: `package.json` requires Node.js 22.x while the project setting says 26.x.
- Static JavaScript/source checks passed for `public/index.html`, `api/mcp.js`, `lib/analyzer.js`, `lib/engine.js` and relevant test sources. A manual analyzer harness passed 13 focused assertions. This is **not** the same as running `npm test`.
- Full `npm test` under clean Node 22 remains **not run** in this session: required packages are not installed locally and network DNS is unavailable; no Vercel sandbox was created without confirmed authorization for any potentially billable execution.
- GitHub Actions is **not active** because the connected GitHub integration returned 403 for writes to `.github/workflows`. README documents this; no green CI run is claimed.
- Actual mobile/desktop browser interactions remain unverified because the connected browser requires an originating browser context that was not available.
- The existing private ChatGPT plugin was updated in place to version `0.4.0` and its `mcp.json` points to the deployed endpoint. Its connection/tools still need verification from an actual plugin-capable ChatGPT session.

## Stage 1B additions
- Repository Brain: static file inventory, symbols, local-import resolution, event/command/test heuristics, security-oriented findings, bounded query-ranked context and secret-file exclusion/redaction.
- MCP: `analyze_bot_project`, `build_project_context`, `audit_bot_project`, and `benchmark_bot`; more useful category-level before/after diff evidence; audit status now fails on startup errors or critical/high findings.
- UI: filterable file list, add/rename/move/delete paths, undo/redo for editor changes, up to 10 manual browser-local checkpoints, full audit + scenario tests, context-pack controls and a bounded benchmark action.
- Additional regression cases added for analysis/context redaction, endpoint size/batch limits, audit failures and before/after category changes. These test files are syntax-checked but the full Node test suite still needs execution in CI or a clean local environment.


## Thuku end-to-end simulator probe (2027-01-01)

- Retrieved Thuku `main` source through MewCP and ran its actual `startup.js` plus 15 real command modules inside the deployed simulator. **15/15 scenario assertions passed**: admin dashboard, moderation clear, owner-only `say` guard, AFK, anagram start/guess, calculator, choose, dice, quote, button-driven RPS, server permission audit, server info, bank, daily reward, and trigger slash action.
- A separate economy transfer scenario passed after both simulated users entered the economy: Thuku replied “Transfer completed” and sent 10 units to Alice. A separate low-level probe passed CommonJS `require.resolve`/cache eviction, atomic synchronous and asynchronous virtual-file writes, attachment construction, audit/interaction enum reads, safe comparison shim, no-op Express registration, canvas placeholder behavior, and explicit Groq request blocking.
- To get the real entry point to boot, the simulator runtime was extended for `require.resolve`/`require.cache`, `crypto.timingSafeEqual`, virtual `fs.promises` and atomic file APIs, `AttachmentBuilder`, `InteractionType`, `AuditLogEvent`, route-registration-only Express, placeholder canvas, and a Groq SDK adapter that always blocks live inference. These are simulator adapters, not substitutes for production dependencies.
- Test isolation deliberately substituted offline stubs for Thuku's `item-audit.js`, `ai-provider.js`, and `ai-tools.js`, and used an empty virtual database. The real item-audit engine, AI provider responses, actual HTTP/webhooks, genuine canvas output, and real Discord Gateway/REST were **not** covered.
- Three Node regression tests were added for CommonJS cache behavior, sync/async virtual FS writes, and offline adapters. Their source passed a syntax-only check and equivalent behaviors passed the hosted simulator probe; the complete `npm test` suite still has **not** been executed under Node.js 22.
- GitHub Actions workflow creation was attempted through MewCP but GitHub returned 404 while creating the workflow tree; an earlier write attempt also received 403. No active CI workflow or green CI run is claimed. Live health endpoint remained HTTP 200 and explicitly reports `realDiscordConnected: false`.


## Stage 1C — Studio UI and repository MCP tools (2027-01-01)

- Added dedicated Commands, Preview, API Lab, Coverage, and Release panels to `public/index.html`, keeping the existing Code, Tests, Brain, Logs, AI Guide and Members workflows.
- Commands scans source text for common slash-command registration patterns, shows file/line evidence, supports filtering, and can generate a starter command module in the local workspace. Dynamic command registration can be missed; the scaffold must be connected to the project's loader.
- Preview adds a Discord-like embed form, emoji-rich component examples, and copyable message JSON. The preview buttons are illustrative and are not connected to Discord.
- API Lab separates deterministic offline API fixtures from fixed allow-listed live GET quick checks. It does not permit arbitrary target URLs or write requests.
- Coverage maps detected command registrations and test references. It is not instrumented code coverage.
- Release checklist separates local/simulated evidence from live Discord verification.
- Added MCP source tools `inspect_command`, `trace_command_execution`, `find_related_files`, and `get_dependency_graph`; added three regression cases for the new MCP tool contracts and evidence output.
- GitHub push succeeded at commit `058d0122f3e44738b9e8f3102e7b7acb4886ed9f`; Vercel reported the matching production deployment `READY`. The health endpoint returned HTTP 200 and explicitly reports `realDiscordConnected: false`.
- A dedicated simulator scenario verified an emoji-rich ticket embed and button: **1 passed, 0 failed**. A combined validation/test/screenshot call timed out and is not counted as a pass.
- A GET request to `/api/mcp` returned expected HTTP 405, confirming it requires POST; actual JSON-RPC POST tools/list and tools/call have **not** been verified live in this turn.
- GitHub Actions workflow creation remains blocked by a 404 from the connected GitHub write integration. Full Node.js 22 `npm test`, browser-based phone/desktop interaction tests, and live Discord Gateway/REST tests remain unverified.
- The private ChatGPT plugin was updated in place from version `0.4.1` to `0.4.2` with refreshed Studio/verification instructions. The plugin update does not itself prove that every ChatGPT client has reloaded the new skill/tool list.


## Stage 1D — Discord REST API compatibility lab (2027-01-01)

- Researched all four requested repositories. Fauxcord is the strongest JavaScript REST+Gateway mock candidate for a separately hosted integration service; Glideapps Fake Discord is a multi-tenant REST test service built for Fling; SimCord is an MIT-licensed in-process Python/discord.py simulator; Librecord is an AGPL-3.0 full self-hosted chat platform, not a lightweight test dependency.
- Added `POST /api/discord-emulator`, a bounded stateless Vercel adapter with Discord-shaped REST v10 responses, isolated seeded test world, simulator-only tokens, stateful message create/list/edit/delete, guild/channel reads, reaction writes, guild command overwrite, and injected 429/500 failures.
- Added a Discord API panel with request route/method/body builder, fault injection, response inspector, request history, state counts, reset, and links to the four projects.
- Added automated tests for auth isolation, message persistence, edit/delete, command validation, unknown routes, size limits and rate-limit behavior.
- This is an independent partial implementation; no code from those repositories was vendored. It is not a full Discord clone and its outer POST envelope is not a drop-in REST base URL for arbitrary unmodified bots. Gateway WebSocket, OAuth2, voice, CDN upload and full permissions remain unimplemented.
- For full fidelity, run Fauxcord or discord-test-server as a separate long-running service; Vercel hosts the Studio and stateless adapter, not a persistent Gateway server.


## Stage 1E — Interaction callbacks and optional Fauxcord bridge (2027-01-01)

- Extended the simulated REST adapter with interaction callbacks for initial replies, deferred replies, deferred component updates, autocomplete acknowledgements, and modal acknowledgements. Added original-response GET/PATCH/DELETE and follow-up webhooks, with duplicate-acknowledgement errors and ephemeral flags.
- Initially added an external REST mock bridge, then replaced it with the licensed discord-test-server bridge in Stage 1F below. The deprecated Fauxcord implementation is no longer in the current adapter.
- Expanded the Discord API UI with local/upstream modes, route entries for interaction callbacks and webhook response flows, and request examples that change with the selected route.
- Added regression tests for interaction reply/follow-up, deferred edit, duplicate acknowledgment, unknown interaction, autocomplete/modal callback acknowledgements, and safe path validation.
- Important: Fauxcord's Gateway is a persistent WebSocket service and cannot be hosted as a normal Vercel serverless route; this bridge only forwards REST HTTP. No upstream instance is configured in the current Vercel project.


## Stage 1F — Licensed emulator integration

- Verified via MewCP that anatolyben/discord-test-server has a root MIT LICENSE and package metadata declaring MIT, Node.js >=20, and one runtime dependency. Its README documents REST v10, Gateway WebSocket, interactions, OAuth2, CDN and a control API.
- Replaced the earlier Fauxcord proxy with an optional discord-test-server REST bridge. It uses server-side DISCORD_TEST_SERVER_URL and DISCORD_TEST_SERVER_TOKEN plus a 24+ character DISCORD_TEST_SERVER_PROXY_KEY required from the browser. The key comparison is timing-safe; the browser key is never stored in localStorage.
- The upstream path is restricted to /api/v10; official Discord domains, redirects, URL injection, oversized responses and unsafe origins are blocked. The bridge is not active until server-side environment variables are configured.
- The Discord API UI offers external mode, a manual REST path override for upstream-specific IDs and a check-connection button. Local demo state remains separate from remote upstream state.
- The fake server's unauthenticated /_fake control API must be blocked by the upstream host's reverse proxy/access policy. Vercel does not proxy persistent Gateway WebSockets.
- Fauxcord's inspected repository had no LICENSE file and declared package.json private; Glideapps fake-discord had no root LICENSE found. Neither is selected for redistribution. SimCord is MIT but targets Python discord.py; Librecord is AGPL-3.0 full-server software.
- No external test-server instance has been provisioned, and no Vercel environment secrets were set because the URL, fake token and proxy key do not exist in the project. Until configured, external mode intentionally reports a not-enabled status. Full upstream REST+Gateway verification remains blocked until a persistent server is deployed.


## Stage 1F — Licensed emulator integration

- Verified via MewCP that anatolyben/discord-test-server has a root MIT LICENSE and package metadata declaring MIT, Node.js >=20, one runtime dependency, REST v10, Gateway WebSocket, interactions, OAuth2, CDN and test-control API.
- Replaced the earlier Fauxcord proxy with an optional discord-test-server REST bridge. It uses server-side DISCORD_TEST_SERVER_URL and DISCORD_TEST_SERVER_TOKEN plus a 24+ character DISCORD_TEST_SERVER_PROXY_KEY required from the browser. The key comparison is timing-safe and the key is not stored in localStorage.
- The upstream route is restricted to /api/v10; official Discord domains, redirects, unsafe origins, URL injection and oversized responses are blocked. The proxy has a five-second timeout. The upstream remains inactive until server-side environment variables are configured.
- Added manual route override and a Check external server action. Local demo counters are separated from the upstream's independent state.
- Documented that the test server's unauthenticated /_fake control API must be blocked by the upstream host's reverse proxy/access policy. Vercel does not proxy persistent Gateway WebSockets.
- Fauxcord's inspected repository had no LICENSE and declared package.json private; the GlideApps fake-discord repository had no root LICENSE found. Neither is selected for redistribution. SimCord is MIT but targets Python discord.py; Librecord is AGPL-3.0 full-server software.
- No upstream server was provisioned or Vercel environment secrets set in this deployment. Until configured, external mode intentionally reports the upstream as not enabled. Full upstream REST+Gateway verification remains blocked until a persistent server is hosted.


## Stage 1G — API Lab clarity and open-source comparison
- Added an in-app comparison of the four researched projects and the reasons the MIT discord-test-server is selected for optional external REST integration.
- Corrected the API Lab introduction: local mode uses a browser-carried virtual world; external mode sends REST calls to the configured fake test server, never to official Discord.
- The external Gateway still requires direct connection to the separate persistent test-server host; Vercel does not proxy it.
