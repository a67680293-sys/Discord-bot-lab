# Research Notes — UI and Simulator Building Blocks

Research date: 2026-12-31

## UI references
- https://github.com/igorm84/rediscord — Next.js/Tailwind Discord-inspired UI recreation. Treat as a visual/reference project, not a complete bot runtime. Inspect the repository's current license and asset provenance before reusing code.
- https://github.com/AzaanUllah-Khan/Discord-UI-Clone — HTML/CSS/JS responsive UI clone. Useful for layout study; not a bot execution engine.
- https://github.com/twlite/discord-ui-clone — HTML-based UI clone; possible layout reference.
- https://github.com/alimahdi-t/discord_ui_clone — Next.js/Tailwind responsive interface; possible layout reference.

## Editor references
- CodeMirror 6: https://github.com/codemirror/dev — suitable candidate for a modular browser editor with language support. Integrate only after confirming deployment bundling and fallback behavior.
- https://github.com/design-sparx/code-editor-x — small multi-file editor example using CodeMirror 6; inspect license, dependencies, and maintenance before borrowing code.

## Integration guidance
- Prefer small, licensed components over copying an entire clone.
- Do not reuse Discord logos, official artwork, proprietary fonts, or brand assets without permission. Use original Bot Lab branding and a Discord-inspired layout.
- Pin dependency versions and review license files before incorporating third-party source.
- Keep the execution engine independent from the visual UI.
- Any untrusted bot code must stay in the isolated runtime; do not move it into unrestricted server-side Node.js.
- Treat the current list as research leads, not proof that a repository is safe, maintained, or compatible. Re-check source and licenses before integrating.


## Repository Brain / editor / simulator research (reviewed 2027-01-01)
These projects informed design choices; no third-party source has been copied wholesale.

- **GroundGraph** — https://github.com/kyanosq/groundgraph — evidence-linked graph between code, docs, tests and requirements. Inspired the principle that context should point to evidence, not produce ungrounded claims.
- **GraphCode** — https://github.com/ericnerwala/GraphCode — codebase knowledge graph, local indexing and ranked context packs. Inspired query-ranked context selection and explicit file provenance.
- **ShardIndex** — https://github.com/xzrka/shardindex — symbol-level indexing, impact analysis, token budgeting, incremental index/cache. Informed future work on incremental symbol graphs and dependency-aware test selection.
- **Monaco Editor** — https://github.com/microsoft/monaco-editor — rich VS Code editor and diff features. Its official site warns Monaco is not supported on mobile browsers, so it should not be adopted as the only editor for this phone-first project.
- **Fauxcord** — https://github.com/tomacheese/fauxcord — stateful Discord REST/WebSocket mock server. Useful reference for compatibility testing, but its separate server/container architecture is not a direct drop-in for the current single-page Vercel app.
- **discord.js** — https://github.com/discordjs/discord.js — source of Discord API conventions the simulator emulates. The simulator implements only a documented subset; it is not a full replacement for Discord's API.

Implementation decisions:
- Keep the QuickJS WASM runtime and explicit resource limits rather than running imported bot code inside the Vercel Node process.
- Start with a dependency-free static repository map and bounded context pack to avoid adding native parsers or requiring API keys.
- Treat static findings as heuristics; pair them with startup simulation and regression tests.
- Keep editor ergonomics phone-first; evaluate larger editor libraries only with a mobile compatibility test and a bundle/network fallback plan.
