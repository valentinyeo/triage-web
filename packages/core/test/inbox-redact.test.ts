import { describe, expect, it } from "@effect/vitest";

import {
  findLeaks,
  redactSavedRun,
  savedRunPrivateValues,
} from "../src/index.js";
import type { SavedRun, Topic } from "../src/index.js";

const saved: SavedRun = {
  labels: {
    archive: [
      {
        account: "fixture-mail-1@example.invalid",
        at: "2026-11-13T10:00:00Z",
        thread_id: "thread-fixture-1",
      },
    ],
    labels: [
      {
        account: "fixture-mail-1@example.invalid",
        at: "2026-11-13T10:00:00Z",
        label: "INBOX",
        thread_id: "thread-fixture-2",
      },
    ],
  },
  priorities: {
    items: [
      {
        account: "client-workspace.slack.com",
        from: "Fixture Person One",
        last_message_at: "2026-11-13T10:00:00Z",
        members: [
          {
            account: "client-workspace.slack.com",
            act: 0.5,
            due: null,
            from: "+15550100001",
            full: [
              {
                f: "Fixture Person One",
                t: "2026-11-13T09:00:00Z",
                x: "Fixture message one. Reply to fixture-mail-1@example.invalid or call +1 555 010 4001.",
              },
            ],
            i: 2,
            know: 0.6,
            last_message_at: "2026-11-13T10:00:00Z",
            new: true,
            score: 10,
            source: "whatsapp",
            subject: "Fixture subject one",
            text: "Fixture text one",
            thread_id: "thread-fixture-3",
            turn: "them",
            u: 3,
            url: "https://fixture.example/item/1",
          },
        ],
        noise: 0.2,
        score: 80,
        source: "whatsapp",
        subject: "Fixture subject one",
        tag: "grpA",
        thread_id: "thread-fixture-4",
        unread: false,
        url: "https://client-workspace.slack.com/archives/C0FIXTURE1",
      } satisfies Topic,
    ],
  },
  ranked: {
    errors: [
      {
        account: "fixture-mail-3@example.invalid",
        error: "Fixture account error 1",
      },
    ],
    items: [
      {
        account: "fixture-mail-1@example.invalid",
        band: "sure",
        category: "person_waiting",
        confidence: 0.8,
        from: "Fixture Person One",
        full: [
          {
            f: "Fixture Person One",
            t: "2026-11-13T09:30:00Z",
            x: "Fixture ranked message. Call +1 555 010 4003.",
          },
        ],
        last_message_at: "2026-11-13T10:00:00Z",
        needs_reply: 0.9,
        noise: 0.1,
        score: 90,
        source: "mail",
        subject: "Fixture subject two",
        text: "Fixture ranked text one",
        thread_id: "thread-fixture-5",
        unread: true,
        url: "https://fixture.example/item/2",
        why: "Fixture judgement reason 1",
      },
    ],
  },
  run: {
    run: { cost_usd: 0.01, id: "2026-11-13-1300", state: "ok" },
    sources: [
      {
        account: "fixture-mail-3@example.invalid",
        reason: "Fixture account error 1",
        source: "mail",
        state: "failed",
      },
    ],
  },
  todos: {
    account: "todo",
    error: null,
    items: [
      {
        account: "todo",
        from: "Fixture Person One",
        full: [
          {
            f: "Fixture Person One",
            t: "2026-11-13T09:00:00Z",
            x: "Fixture message two. Reply to fixture-mail-2@example.invalid or call +1 555 010 4002.",
          },
        ],
        last_message_at: "2026-11-13T10:00:00Z",
        source: "todo",
        subject: "Fixture subject three",
        text: "Fixture subject three",
        thread_id: "thread-fixture-6",
        url: "https://fixture.example/item/3",
      },
    ],
  },
};

const redacted = redactSavedRun(saved);

describe("redactSavedRun", () => {
  it("swaps message text, names, emails and phone numbers", () => {
    const item = redacted.ranked.items.at(0);
    const topic = redacted.priorities.items.at(0);
    const member = topic?.members?.at(0);
    const message = member?.full?.at(0);
    const todoMessage = redacted.todos.items.at(0)?.full.at(0);

    expect(item?.subject).not.toBe("Fixture subject two");
    expect(item?.subject.endsWith("(redacted)")).toBe(true);
    expect(item?.account).toBe("account1@example.invalid");
    expect(item?.url.startsWith("https://example.invalid/")).toBe(true);
    expect(member?.from).toMatch(/^\+1555/u);
    expect(message?.x).toContain("(redacted)");
    expect(message?.f).toBe(item?.from);
    expect(todoMessage?.x).toContain("(redacted)");
    expect(redacted.run.sources.at(0)?.reason).not.toBe(
      "Fixture account error 1"
    );
  });

  it("swaps a ranked row's own message text", () => {
    const item = redacted.ranked.items.at(0);

    expect(item?.text).toMatch(/\(redacted\)$/u);
    expect(item?.full?.at(0)?.x).toContain("(redacted)");
    expect(item?.full?.at(0)?.f).toBe("Person 1");
  });

  it("keeps one alias per person across files", () => {
    const item = redacted.ranked.items.at(0);
    const member = redacted.priorities.items.at(0)?.members?.at(0);

    expect(item?.from).toBe("Person 1");
    expect(member?.full?.at(0)?.f).toBe("Person 1");
  });

  it("leaves no private value in the safe copy", () => {
    const privateValues = savedRunPrivateValues(saved);

    expect(privateValues.length).toBeGreaterThan(0);
    expect(findLeaks(JSON.stringify(redacted, null, 2), privateValues)).toEqual(
      []
    );
    expect(
      findLeaks(JSON.stringify(saved, null, 2), privateValues).length
    ).toBeGreaterThan(0);
  });
});
