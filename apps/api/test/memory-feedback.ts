import { InboxFeedbackPort, uniqueItemIds } from "@triage-web/core";
import type { FeedbackSnapshot } from "@triage-web/core";
import { Effect, Layer, Ref } from "effect";

const emptyFeedback: FeedbackSnapshot = {
  corrections: [],
  overrides: [],
  rules: [],
};

export const memoryFeedbackLayer = Layer.effect(
  InboxFeedbackPort,
  Effect.gen(function* memoryFeedback() {
    const state = yield* Ref.make(emptyFeedback);
    const numbers = yield* Ref.make<ReadonlyMap<string, number>>(new Map());

    return InboxFeedbackPort.of({
      clearTier: (itemId) =>
        Ref.update(state, (current) => ({
          ...current,
          overrides: current.overrides.filter(
            (entry) => entry.itemId !== itemId
          ),
        })),
      deleteRule: (ruleId) =>
        Ref.modify(state, (current) => [
          current.rules.some((rule) => rule.id === ruleId),
          {
            ...current,
            rules: current.rules.filter((rule) => rule.id !== ruleId),
          },
        ]),
      ensureIncidentNumbers: (itemIds) =>
        Ref.modify(numbers, (current) => {
          const wanted = new Set(uniqueItemIds(itemIds));
          const next = new Map(current);

          for (const itemId of wanted) {
            if (!next.has(itemId)) {
              next.set(itemId, next.size + 1);
            }
          }

          return [
            new Map([...next].filter(([itemId]) => wanted.has(itemId))),
            next,
          ];
        }),
      getFeedback: Ref.get(state),
      recordTier: ({ correction, override, rule }) =>
        Ref.update(state, (current) => ({
          corrections: [correction, ...current.corrections].slice(0, 20),
          overrides: [
            ...current.overrides.filter(
              (entry) => entry.itemId !== override.itemId
            ),
            override,
          ],
          rules:
            rule === null
              ? current.rules
              : [
                  ...current.rules.filter(
                    (entry) => entry.matchKey !== rule.matchKey
                  ),
                  rule,
                ],
        })),
    });
  })
);
