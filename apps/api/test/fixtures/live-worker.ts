import { Effect } from "effect";

import { LiveRoom } from "../../src/live-room.js";

export { default } from "../../src/worker.js";

export class TestLiveRoom extends LiveRoom {
  override fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;

    if (path === "/synthetic/alarm") {
      return Effect.runPromise(
        Effect.promise(() => this.context.storage.getAlarm()).pipe(
          Effect.map((alarm) => Response.json({ alarm }))
        )
      );
    }

    if (path === "/synthetic/stale") {
      return Effect.runPromise(
        Effect.promise(() =>
          this.context.storage.put("freshness", {
            lastIngestAt: 1,
            stale: false,
          })
        ).pipe(
          Effect.andThen(
            Effect.promise(() => this.context.storage.setAlarm(1))
          ),
          Effect.as(Response.json({ scheduled: true }))
        )
      );
    }

    return super.fetch(request);
  }
}
