# Discord API emulator integration

The Studio now includes a **partial REST API v10 compatibility adapter** based on documented Discord API response shapes and patterns from open-source testing projects. It is an independent implementation; code from the linked projects is not vendored.

Endpoint: `POST /api/discord-emulator`. The request envelope includes `method`, `path`, `authorization`, `body`, and `world`. The response returns simulated HTTP status, Discord-shaped JSON, rate-limit headers and an updated world snapshot. Carrying state in each request makes the adapter deterministic on stateless Vercel functions. This is not a drop-in REST base URL for unmodified bots.

## Implemented routes
- `GET /api/v10/users/@me`, `GET /api/v10/gateway/bot` (metadata only), `GET /api/v10/users/@me/guilds`
- `GET /api/v10/guilds/:guildId`, `GET /api/v10/guilds/:guildId/channels`, `GET /api/v10/channels/:channelId`
- `POST|GET /api/v10/channels/:channelId/messages`
- `PATCH|DELETE /api/v10/channels/:channelId/messages/:messageId`
- `PUT /api/v10/channels/:channelId/messages/:messageId/reactions/:emoji/@me`
- `GET|PUT /api/v10/applications/:applicationId/guilds/:guildId/commands`
- Test-only injected HTTP 429 and 500 responses.

Only fake tokens beginning with `sim_` or `test_` are accepted. Request size, message length, embeds, components, commands and history are bounded. Unknown routes fail closed.

## Boundaries
No actual Gateway WebSocket, OAuth2, voice, CDN upload, full permission hierarchy, full interaction lifecycle, or complete API parity. This adapter is safe for simulation only, not production traffic.

## Open-source projects researched
- [Fauxcord](https://github.com/tomacheese/fauxcord): stateful REST v10 mock with Gateway; best candidate for a separate long-running integration-test service.
- [Fake Discord Service](https://github.com/glideapps/fake-discord): multi-tenant REST test service with persisted state and signed interaction test controls, built for Fling.
- [SimCord](https://github.com/SilentHacks/simcord): MIT-licensed in-process simulator for Python `discord.py`, not a JS REST server.
- [Librecord](https://github.com/libre-cord/librecord): AGPL-3.0 full self-hosted chat platform with database/server stack; not a lightweight test dependency.
- [discord-test-server](https://www.npmjs.com/package/discord-test-server): Node local fake Discord with REST, Gateway, OAuth2 and CDN; review its current source/license before dependency adoption.

For full fidelity, run Fauxcord or discord-test-server as a separate long-running test service. Vercel is suitable for the Studio and stateless adapter, not a persistent Gateway WebSocket service with SQLite.
