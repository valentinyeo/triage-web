import { BriefError, BriefPort } from "@triage-web/core";
import { Effect, Layer } from "effect";

import { BriefStore } from "./brief-store.js";

const storageError = () => new BriefError({ code: "brief_storage_failed" });

export const briefPortLayer = Layer.effect(
  BriefPort,
  Effect.gen(function* buildBriefPort() {
    const store = yield* BriefStore;

    return BriefPort.of({
      clearMark: (itemId) =>
        store.clearMark(itemId).pipe(Effect.mapError(storageError)),
      getLatest: store.getLatest.pipe(Effect.mapError(storageError)),
      listQueuedArchives: store.listQueuedArchives.pipe(
        Effect.mapError(storageError)
      ),
      publishRun: (run, items) =>
        store
          .publishRun(
            run,
            items.map((item) => ({ ...item, runId: run.id }))
          )
          .pipe(Effect.mapError(storageError)),
      recordArchiveSync: (sync) =>
        store.recordArchiveSync(sync).pipe(Effect.mapError(storageError)),
      setMark: (mark) =>
        store.setMark(mark).pipe(Effect.mapError(storageError)),
      upsertClients: (clients) =>
        store.upsertClients(clients).pipe(Effect.mapError(storageError)),
    });
  })
);
