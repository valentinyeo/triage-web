import { InboxDataSchema } from "../../src/inbox/contracts.js";

const thread = {
  account: "account@example.invalid",
  from: "Person 1",
  last_message_at: "2026-11-13T12:00:00Z",
  source: "mail",
  subject: "Safe test subject",
  thread_id: "safe-thread-1",
  url: "https://example.invalid/thread/1",
} as const;

export const safeInbox = InboxDataSchema.make({
  actions: [
    {
      account: thread.account,
      at: "2026-11-13",
      kind: "archive",
      thread_id: "old-thread",
    },
  ],
  items: [
    {
      ...thread,
      judgement: {
        band: "sure",
        category: "person_waiting",
        confidence: 0.9,
        needs_reply: 1,
        noise: 0,
        score: 88,
        why: "Safe test reason",
      },
      unread: true,
    },
  ],
  run: { cost_usd: 0, id: "safe-run-1", state: "ok" },
  sources: [{ account: thread.account, source: "mail", state: "ok" }],
  todos: [
    {
      ...thread,
      full: [{ f: "Person 1", t: thread.last_message_at, x: "Safe test body" }],
      text: "Safe test body",
    },
  ],
  topics: [
    {
      ...thread,
      members: [
        {
          ...thread,
          act: 1,
          due: null,
          full: null,
          i: 2,
          know: 0,
          new: true,
          score: 88,
          text: null,
          turn: "me",
          u: 3,
        },
      ],
      noise: null,
      score: 88,
      summary: {
        due: "",
        new: "Safe update",
        next_action: "Safe action",
        people: [{ item: 0, name: "Person 1", said: "Safe test" }],
        sources: [0],
        what: "Safe subject",
        who_waits: "Person 1",
        why_now: "Safe reason",
      },
      tag: "safe",
      unread: null,
    },
  ],
});
