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
- [discord-test-server](https://github.com/anatolyben/discord-test-server): verified MIT-licensed Node test server with REST v10, Gateway WebSocket, interactions, OAuth2, CDN and a test-control API. Selected as the preferred optional upstream.
- [SimCord](https://github.com/SilentHacks/simcord): MIT-licensed in-process simulator for Python discord.py, not a JavaScript REST server.
- [Librecord](https://github.com/libre-cord/librecord): AGPL-3.0 full self-hosted chat platform with a database/server stack; not a lightweight testing dependency.
- [Fauxcord](https://github.com/tomacheese/fauxcord): technically capable REST/Gateway mock, but the inspected repository has no LICENSE file and its package.json declares it private. It is not selected for redistribution.
- [Fake Discord Service](https://github.com/glideapps/fake-discord): multi-tenant REST test service built for Fling; a root LICENSE file was not found in this inspection, so it is not vendored or selected.

For full fidelity, host the MIT discord-test-server as a separate long-running Node service. Vercel hosts the Studio and REST bridge, not the persistent Gateway WebSocket. Do not expose the test server's unauthenticated /_fake control API publicly.


## Optional external discord-test-server upstream mode

The UI offers **Built-in REST simulator** and **External discord-test-server (MIT)** modes. The bridge only proxies /api/v10 routes to DISCORD_TEST_SERVER_URL, adds the server-side fake token from DISCORD_TEST_SERVER_TOKEN, blocks official Discord domains and redirects, uses a five-second timeout, and caps responses at 256 KB. Each browser session must also supply DISCORD_TEST_SERVER_PROXY_KEY; it is not stored in localStorage. The external upstream is inactive until these server-side variables are configured.

discord-test-server runs REST, Gateway WebSocket, OAuth2, CDN and control APIs in one Node process. Host it as a separate long-running service that supports WebSockets; do not try to run its Gateway process inside a Vercel serverless function. Configure DISCORD_TEST_SERVER_URL, DISCORD_TEST_SERVER_TOKEN, and a high-entropy DISCORD_TEST_SERVER_PROXY_KEY in Vercel's server-side environment variables. The Vercel bridge forwards REST HTTP only; bot clients must connect directly to the test server's Gateway URL. Its /_fake control API must be blocked from public access by the upstream host's reverse proxy or access policy.


## Setup the MIT upstream

1. On a separate persistent Node.js host, install Node 20+ and run the command below (or use the package inside a small Node service).

    npx discord-test-server --demo --port 8787

2. Keep the server's /_fake control API private. It is unauthenticated by design. A reverse proxy should deny public requests to /_fake while permitting the required REST, Gateway, OAuth2 and CDN routes.
3. Add these as server-side Vercel environment variables: DISCORD_TEST_SERVER_URL (HTTPS origin only, no path or query), DISCORD_TEST_SERVER_TOKEN (fake bot token generated by the test server), and DISCORD_TEST_SERVER_PROXY_KEY (a strong random key at least 24 characters long).
4. Open Discord API Lab, select External discord-test-server (MIT), enter the proxy key, and press Check external server. HTTP 200 from GET /api/v10/users/@me confirms REST connectivity only.
5. For full bot tests, configure a dedicated test build to use the fake server's REST URL and Gateway URL. The Vercel bridge does not tunnel WebSockets or execute bot source inside that separate process.

Never use a real Discord bot token in the emulator settings. The MIT package is an independent mock and is not affiliated with Discord.
