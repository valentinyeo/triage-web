import type { DurableObjectNamespace } from "@cloudflare/workers-types";

export { LiveRoom } from "./live-room.js";

interface Environment {
  readonly LIVE_ROOM: DurableObjectNamespace;
}

export default {
  fetch(request: Request, environment: Environment): Promise<Response> {
    return environment.LIVE_ROOM.getByName("inbox").fetch(request);
  },
};
