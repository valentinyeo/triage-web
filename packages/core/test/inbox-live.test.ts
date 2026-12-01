import { expect, it } from "@effect/vitest";
import { Clock, Effect } from "effect";
import { TestClock } from "effect/testing";

import { isStale, nextStaleCheck, staleAfter } from "../src/inbox/live.js";

it.effect(
  "marks stale at 45 minutes during Berlin work hours using a test clock",
  () =>
    Effect.gen(function* workHours() {
      yield* TestClock.setTime(Date.parse("2026-01-05T09:00:00Z"));
      const ingested = yield* Clock.currentTimeMillis;

      expect(staleAfter(ingested)).toBe(45 * 60_000);
      yield* TestClock.adjust("44 minutes");
      expect(isStale(ingested, yield* Clock.currentTimeMillis)).toBe(false);
      yield* TestClock.adjust("1 minute");
      expect(isStale(ingested, yield* Clock.currentTimeMillis)).toBe(true);
    })
);

it.effect("allows 90 minutes on evenings and weekends using a test clock", () =>
  Effect.gen(function* outsideHours() {
    for (const start of [
      "2026-01-05T19:00:00Z",
      "2026-01-10T09:00:00Z",
      "2026-01-11T09:00:00Z",
    ]) {
      yield* TestClock.setTime(Date.parse(start));
      const ingested = yield* Clock.currentTimeMillis;

      expect(staleAfter(ingested)).toBe(90 * 60_000);
      yield* TestClock.adjust("89 minutes");
      expect(isStale(ingested, yield* Clock.currentTimeMillis)).toBe(false);
      yield* TestClock.adjust("1 minute");
      expect(isStale(ingested, yield* Clock.currentTimeMillis)).toBe(true);
    }
  })
);

it.effect(
  "rechecks hour boundaries and respects summer time and weekday boundaries",
  () =>
    Effect.gen(function* boundaries() {
      const ingested = Date.parse("2026-01-05T06:30:00Z");

      yield* TestClock.setTime(ingested);
      expect(nextStaleCheck(ingested, yield* Clock.currentTimeMillis)).toBe(
        Date.parse("2026-01-05T07:00:00Z")
      );
      yield* TestClock.adjust("30 minutes");
      expect(staleAfter(yield* Clock.currentTimeMillis)).toBe(45 * 60_000);
      expect(nextStaleCheck(ingested, yield* Clock.currentTimeMillis)).toBe(
        ingested + 45 * 60_000
      );
      yield* TestClock.adjust("15 minutes");
      expect(isStale(ingested, yield* Clock.currentTimeMillis)).toBe(true);
      expect(staleAfter(Date.parse("2026-07-06T06:00:00Z"))).toBe(45 * 60_000);
      expect(staleAfter(Date.parse("2026-07-06T18:00:00Z"))).toBe(90 * 60_000);
      expect(staleAfter(Date.parse("2026-01-09T19:00:00Z"))).toBe(90 * 60_000);
      expect(isStale(null, yield* Clock.currentTimeMillis)).toBe(true);
    })
);
