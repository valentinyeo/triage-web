# Live inbox sync

SOFT-1954 makes committed item marks and ingest freshness visible to every connected device.

## Sub-features

- `live-devices` delivers a committed action to both devices, including after the room hibernates.
- `live-retry` returns the original result for an action ID without overwriting a later mark.
- `live-reconnect` sends current marks and freshness to a new socket.
- `live-auth` rejects missing, wrong, or unconfigured bearer credentials before upgrading.
- `live-stale` marks stale after 45 minutes in Berlin weekday work hours, or 90 minutes otherwise, then clears on good ingest.

## How to get to it (user POV)

- Connect to `wss://triage-web-api.yeoux.net/live` with `Authorization: Bearer <INGEST_TOKEN>` using a client that supports headers.
- Read the initial state message, then apply action messages by item ID and increasing mark sequence.
- Submit `{ actionId, itemId, kind: "archive" }` to `POST /api/action` with the same bearer header. Both connected devices receive the committed mark.
- Retry that action ID. The original result returns without changing a later mark or broadcasting again.
- Reconnect after a missed event. The initial state includes all current marks. `POST /api/liveState` with `{}` reads the same state without a socket.
- On an ingest message, use the existing snapshot/sync capability to reload the complete run.

## Driving it with GitHub CI

Preconditions:

- `gh` is authenticated for `valentinyeo/triage-web`.
- Tests run only on GitHub-hosted runners, with synthetic data.

- **Two devices and retries.** Run `gh pr checks <pr> --repo valentinyeo/triage-web --watch`. The checks job must pass `apps/api/test/live.test.ts`, which connects two sockets, hibernates the room, checks action delivery, retries after a later mark, reconnects, and verifies transactional rollback.
- **Stale.** Read the same checks job with `gh run view <run> --repo valentinyeo/triage-web --log`. The API alarm/ingest case and `packages/core/test/inbox-live.test.ts` must pass. The latter uses Effect's test clock at exact thresholds and Berlin work-hour, weekday and summer-time boundaries.
- **Deploy.** Run `gh run list --repo valentinyeo/triage-web --workflow deploy.yml --limit 5 --json headSha,conclusion,url`. The run for the merged SHA must succeed with the Alchemy live-room binding.

## Gotchas

- Never use real inbox data in verification artifacts or print the bearer token.
- Marks are inbox overlays, not source-system writes. Defer is indefinite.
- Browser WebSocket clients need a trusted relay to attach the bearer header.
- Reconnect loads current state, not durable per-socket message replay.
- Failed runs do not clear stale. Once stale, the flag stays set until a good ingest.
