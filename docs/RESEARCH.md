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
