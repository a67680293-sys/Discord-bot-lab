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
- `POST /api/v10/interactions/:interactionId/:interactionToken/callback` for initial reply, defer, autocomplete, modal acknowledgment and component-update forms
- `GET|PATCH|DELETE /api/v10/webhooks/:applicationId/:interactionToken/messages/@original`
- `POST /api/v10/webhooks/:applicationId/:interactionToken` for follow-up messages
- Test-only injected HTTP 429 and 500 responses.

Only fake tokens beginning with `sim_` or `test_` are accepted. Request size, message length, embeds, components, commands and history are bounded. Unknown routes fail closed.

## Boundaries
No actual Gateway WebSocket, OAuth2, voice, CDN upload, full permission hierarchy, complete component state machine, or full API parity. Interaction response support is partial and should be verified against the chosen discord.js release. This adapter is safe for simulation only, not production traffic.

## Open-source projects researched
- [Fauxcord](https://github.com/tomacheese/fauxcord): stateful REST v10 mock with Gateway; best candidate for a separate long-running integration-test service.
- [Fake Discord Service](https://github.com/glideapps/fake-discord): multi-tenant REST test service with persisted state and signed interaction test controls, built for Fling.
- [SimCord](https://github.com/SilentHacks/simcord): MIT-licensed in-process simulator for Python `discord.py`, not a JS REST server.
- [Librecord](https://github.com/libre-cord/librecord): AGPL-3.0 full self-hosted chat platform with database/server stack; not a lightweight test dependency.
- [discord-test-server](https://www.npmjs.com/package/discord-test-server): Node local fake Discord with REST, Gateway, OAuth2 and CDN; review its current source/license before dependency adoption.

For full fidelity, run Fauxcord or discord-test-server as a separate long-running test service. Vercel is suitable for the Studio and stateless adapter, not a persistent Gateway WebSocket service with SQLite.


## Optional Fauxcord upstream mode

The UI now offers **Built-in REST simulator** and **External Fauxcord upstream** modes. The bridge only proxies `/api/v10/*` paths to the origin set in the server-side `FAUXCORD_BASE_URL`, adds the server-side `FAUXCORD_TEST_TOKEN`, does not follow redirects, times out after five seconds, and limits response bodies. Both environment variables must be test-only configuration; `FAUXCORD_TEST_TOKEN` must start with `sim_` or `test_`. These values are never read from the browser. The hosted site currently reports whether the upstream URL is configured; no external Fauxcord instance is assumed to exist until one is separately hosted.

Fauxcord has a persistent HTTP REST service and Gateway WebSocket. Do not try to run its full Gateway process inside a Vercel serverless function. Host it as a separate long-running Node.js service, then configure the origin and fake token in Vercel's server-only environment settings. The bridge handles REST HTTP only; Gateway clients should connect directly to the Fauxcord test instance. Verify Fauxcord's current license and dependencies from its repository before redistributing or deploying it.
