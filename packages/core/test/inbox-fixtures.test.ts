import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem } from "effect";

import {
  brokenRankedFile,
  fixturesDirectory,
  loadFixtures,
  readRankedFile,
} from "./fixtures/inbox-reader.js";

const TestLayer = NodeServices.layer;

const emailPattern = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/gu;

const phonePattern = /\+\d{6,}/gu;

it.layer(TestLayer)("saved inbox fixtures", (test) => {
  test.effect("reads every safe fixture file into typed records", () =>
    Effect.gen(function* readsAll() {
      const loaded = yield* loadFixtures(fixturesDirectory);
      const fileSystem = yield* FileSystem.FileSystem;
      const present = yield* fileSystem.readDirectory(fixturesDirectory);
      const { snapshot } = loaded;

      expect([...loaded.files].toSorted()).toEqual([...present].toSorted());

      expect(snapshot.items.length).toBeGreaterThan(100);
      expect(snapshot.topics.length).toBeGreaterThan(50);
      expect(snapshot.todos.length).toBeGreaterThan(5);
      expect(snapshot.actions.length).toBeGreaterThan(50);
      expect(snapshot.sources.length).toBeGreaterThan(3);

      const item = snapshot.items.at(0);

      expect(item?.judgement.score).toBeGreaterThan(0);
      expect(item?.subject.endsWith("(redacted)")).toBe(true);
      expect(snapshot.actions.some((action) => action.kind === "label")).toBe(
        true
      );
      expect(snapshot.actions.some((action) => action.kind === "archive")).toBe(
        true
      );
      expect(snapshot.run.state).toBe("ok");
      expect(snapshot.run.cost_usd).toBeGreaterThan(0);
      expect(snapshot.sources.some((source) => source.state === "failed")).toBe(
        true
      );

      const messages = snapshot.topics.flatMap((topic) =>
        (topic.members ?? []).flatMap((member) => member.full ?? [])
      );

      const todoMessages = snapshot.todos.flatMap((todo) => todo.full);

      expect(messages.length).toBeGreaterThan(0);
      expect(todoMessages.length).toBeGreaterThan(0);
      expect(snapshot.topics.some((topic) => topic.summary !== null)).toBe(
        true
      );
    })
  );

  test.effect("swaps every email and phone in the committed fixtures", () =>
    Effect.gen(function* swapsContacts() {
      const fileSystem = yield* FileSystem.FileSystem;
      const loaded = yield* loadFixtures(fixturesDirectory);

      const texts: string[] = [];

      for (const name of loaded.files) {
        texts.push(
          yield* fileSystem.readFileString(`${fixturesDirectory}/${name}`)
        );
      }

      for (const text of texts) {
        const emails = [...text.matchAll(emailPattern)].map(
          (match) => match[0]
        );

        const phones = [...text.matchAll(phonePattern)].map(
          (match) => match[0]
        );

        expect(
          emails.filter((email) => !email.endsWith("@example.invalid"))
        ).toEqual([]);
        expect(phones.filter((phone) => !phone.startsWith("+1555"))).toEqual(
          []
        );
      }
    })
  );

  test.effect("fails a broken fixture with the file and field", () =>
    Effect.gen(function* reportsBroken() {
      const error = yield* Effect.flip(readRankedFile(brokenRankedFile));

      expect(error.file).toContain("ranked.json");
      expect(error.message).toContain("items");
      expect(error.message).toContain("score");
    })
  );
});
