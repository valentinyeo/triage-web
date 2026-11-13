import * as Cloudflare from "@alchemy.run/cloudflare";

export const triageWebStateStoreName =
  "alchemy-state-store-triage-web-state-store";

export const triageWebState = (state = Cloudflare.state) =>
  state({ workerName: triageWebStateStoreName });
