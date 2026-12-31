# Simulator channel permission compatibility

## Goal
Support real Discord.js command patterns that call `guild.members.me.permissionsIn(channel)`, and prevent deferred interactions from hanging due to a missing fake API method.

## Scope
- Add `Member.permissionsIn(channel)` in `lib/runtime.js`.
- Delegate to `channel.permissionsFor(member)` when implemented; otherwise return the member's role-derived permissions.
- Add a regression test in `test/engine.test.js` that defers a slash reply, checks Manage Messages, and edits the reply.
- Channel-specific permission overwrites are not implemented by this compatibility method; the simulator must continue to label those cases as unsupported.
- Tests use the virtual Discord environment only and never contact real Discord or use a real bot token.

## Verification
Run `npm test`, then run the Thuku command suite and compare before/after behavior. Record any failures rather than weakening assertions.
