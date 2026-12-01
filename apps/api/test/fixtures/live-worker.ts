import { LiveRoom } from "../../src/live-room.js";

export { default } from "../../src/worker.js";

export class TestLiveRoom extends LiveRoom {
  override async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;

    if (path === "/synthetic/alarm") {
      const alarm = await this.context.storage.getAlarm();

      return Response.json({ alarm });
    }

    if (path === "/synthetic/stale") {
      await this.context.storage.put("freshness", {
        lastIngestAt: 1,
        stale: false,
      });
      await this.context.storage.setAlarm(1);

      return Response.json({ scheduled: true });
    }

    return await super.fetch(request);
  }
}
