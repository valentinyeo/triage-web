export { LiveRoom } from "./live-room.js";

interface Environment {
  readonly LIVE_ROOM: {
    readonly getByName: (name: string) => {
      readonly fetch: (request: Request) => Promise<Response>;
    };
  };
}

export default {
  fetch(request: Request, environment: Environment): Promise<Response> {
    return environment.LIVE_ROOM.getByName("inbox").fetch(request);
  },
};
