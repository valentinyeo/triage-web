import { expect as assert, it, vi } from "@effect/vitest";
import type { Incident, RankedInbox } from "@triage-web/core/ranked/model";
import { Option } from "effect";
import {
  Command,
  all,
  click,
  expect,
  expectAll,
  given,
  role,
  scene,
  selector,
  text,
} from "foldkit/scene";

import {
  PopReaderHistory,
  PushReaderHistory,
  SyncUrlFilters,
} from "../src/client/command.js";
import {
  availableProjects,
  domIdOf,
  filteredIncidents,
  fyiExpanded,
  tabCount,
} from "../src/client/inbox.js";
import { init } from "../src/client/init.js";
import { Message } from "../src/client/message.js";
import type { AppModel } from "../src/client/model.js";
import { update } from "../src/client/update.js";
import { readUrlFilters, writeUrlFilters } from "../src/client/url-filter.js";
import { view } from "../src/features/app.js";
import { acmeCase, betaCase, feed, loaded } from "./inbox-fixture.js";

const app = { update, view };

const orbitProject = { bg: null, fg: null, icon: null, label: "Orbit" };

const acmeShop: Incident = { ...acmeCase, channel: "#shop" };

const acmeGeneral: Incident = {
  ...acmeCase,
  channel: "#general",
  headline: "Pricing page draft",
  id: "slack:acme:pricing",
  score: 90,
  tier: "soon",
};

const orbitGeneral: Incident = {
  ...betaCase,
  channel: "#general",
  headline: "Orbit weekly notes",
  id: "slack:orbit:notes",
  project: orbitProject,
  score: 95,
  tier: "fyi",
};

const unbadged: Incident = {
  ...betaCase,
  account: "studio",
  headline: "Studio invoice",
  id: "mail:studio:invoice",
  project: null,
  score: 80,
};

const orbitDeferred: Incident = {
  ...orbitGeneral,
  deferUntil: "2026-12-02T07:00:00.000Z",
  headline: "Orbit renewal",
  id: "mail:orbit:renewal",
};

const betaArchived: Incident = {
  ...betaCase,
  archiveReason: "archived",
  headline: "Beta wrap-up",
  id: "mail:beta:wrap-up",
};

const projectFeed: RankedInbox = {
  ...feed,
  archived: [betaArchived],
  deferred: [orbitDeferred],
  inbox: [acmeShop, acmeGeneral, orbitGeneral, unbadged],
};

const scoped = (project: string | null, channel: string | null): AppModel => ({
  ...loaded(projectFeed),
  channelFilter: Option.fromNullishOr(channel),
  projectFilter: Option.fromNullishOr(project),
});

const headlines = (model: AppModel) =>
  filteredIncidents(model).map((incident) => incident.headline);

const counts = (model: AppModel) => [
  tabCount(model, "inbox"),
  tabCount(model, "deferred"),
  tabCount(model, "archived"),
];

const names = (result: ReturnType<typeof update>) =>
  (result.commands ?? []).map((command) => command.name);

const synced = Command.resolve(SyncUrlFilters, Message.CompletedDomTask());

it("reads the project and channel from the address", () => {
  assert(readUrlFilters("?project=acme")).toEqual({
    channel: null,
    project: "acme",
  });
  assert(readUrlFilters("?project=%20acme%20&channel=%23shop")).toEqual({
    channel: "#shop",
    project: "acme",
  });
  assert(readUrlFilters("?project=&channel=%20")).toEqual({
    channel: null,
    project: null,
  });
  assert(readUrlFilters("")).toEqual({ channel: null, project: null });
});

it("starts from the filters in a bookmarked address", () => {
  vi.stubGlobal("location", { search: "?project=acme&channel=%23shop" });

  const { model } = init();

  vi.unstubAllGlobals();

  assert(Option.getOrNull(model.projectFilter)).toBe("acme");
  assert(Option.getOrNull(model.channelFilter)).toBe("#shop");
});

it("writes the filters and keeps the rest of the address", () => {
  const base = "https://triage.example.invalid/inbox?view=wide#top";

  assert(writeUrlFilters(base, " Acme ", " #Shop ")).toBe(
    "https://triage.example.invalid/inbox?view=wide&project=acme&channel=%23Shop#top"
  );
  assert(
    writeUrlFilters(
      "https://triage.example.invalid/inbox?project=acme&view=wide&channel=%23shop#top",
      null,
      null
    )
  ).toBe(base);
  assert(writeUrlFilters(base, null, null)).toBe(base);
});

it("round-trips a project name with spaces and symbols", () => {
  const href = writeUrlFilters(
    "https://triage.example.invalid/",
    "Acme & Orbit",
    null
  );

  assert(readUrlFilters(new URL(href).search).project).toBe("acme & orbit");
});

it("filters by project in any case and falls back to the account", () => {
  assert(headlines(scoped("ACME", null))).toEqual([
    acmeShop.headline,
    acmeGeneral.headline,
  ]);
  assert(headlines(scoped("Studio", null))).toEqual([unbadged.headline]);
  assert(headlines(scoped("nobody", null))).toEqual([]);
});

it("filters by channel with or without the hash", () => {
  const general = [acmeGeneral.headline, orbitGeneral.headline];

  assert(headlines(scoped(null, "general"))).toEqual(general);
  assert(headlines(scoped(null, "#General"))).toEqual(general);
  assert(headlines(scoped("acme", "general"))).toEqual([acmeGeneral.headline]);
});

it("combines the project with the text filter", () => {
  assert(headlines({ ...scoped("acme", null), filter: "pricing" })).toEqual([
    acmeGeneral.headline,
  ]);
  assert(headlines({ ...scoped("acme", null), filter: "orbit" })).toEqual([]);
});

it("counts each tab inside the active filter", () => {
  assert(counts(scoped(null, null))).toEqual([4, 1, 1]);
  assert(counts(scoped("acme", null))).toEqual([2, 0, 0]);
  assert(counts(scoped("orbit", null))).toEqual([1, 1, 0]);
  assert(counts(scoped(null, "general"))).toEqual([2, 1, 0]);
});

it("opens FYI when the project has nothing more urgent", () => {
  assert(fyiExpanded(scoped(null, null))).toBe(false);
  assert(fyiExpanded(scoped("acme", null))).toBe(false);
  assert(fyiExpanded(scoped("orbit", null))).toBe(true);
});

it("lists every project once, busiest first, whatever is active", () => {
  const expected = [
    ["acme", "Acme", 2],
    ["orbit", "Orbit", 1],
    ["beta", "Beta", 0],
  ];

  for (const model of [scoped(null, null), scoped("orbit", null)]) {
    assert(
      availableProjects(model).map((project) => [
        project.key,
        project.label,
        project.inboxCount,
      ])
    ).toEqual(expected);
  }
});

it("toggles a project, selects its first case and syncs the address", () => {
  const start = {
    ...loaded(projectFeed),
    selectedId: Option.some(unbadged.id),
  };

  const picked = update(start, Message.ClickedProject({ project: "Orbit" }));

  assert(Option.getOrNull(picked.model.projectFilter)).toBe("orbit");
  assert(Option.getOrNull(picked.model.selectedId)).toBe(orbitGeneral.id);
  assert(names(picked)).toEqual(["SyncUrlFilters"]);
  assert(picked.commands?.at(0)?.args).toEqual({
    channel: null,
    project: "orbit",
  });

  const cleared = update(
    picked.model,
    Message.ClickedProject({ project: "orbit" })
  );

  assert(Option.isNone(cleared.model.projectFilter)).toBe(true);
  assert(Option.getOrNull(cleared.model.selectedId)).toBe(acmeShop.id);
  assert(cleared.commands?.at(0)?.args).toEqual({
    channel: null,
    project: null,
  });
});

it("selects nothing when the filtered list is empty", () => {
  const picked = update(
    loaded(projectFeed),
    Message.ClickedProject({ project: "beta" })
  );

  assert(Option.isNone(picked.model.selectedId)).toBe(true);
});

it("keeps the project when a channel is picked and drops both with All", () => {
  const picked = update(
    scoped("acme", null),
    Message.ClickedChannel({ channel: "#general" })
  );

  assert(picked.commands?.at(0)?.args).toEqual({
    channel: "#general",
    project: "acme",
  });

  const cleared = update(
    picked.model,
    Message.ClickedProject({ project: null })
  );

  assert(cleared.commands?.at(0)?.args).toEqual({
    channel: null,
    project: null,
  });
});

it("syncs the address again after Back lands on an older entry", () => {
  const opened = update(
    loaded(projectFeed),
    Message.ClickedIncident({ itemId: acmeShop.id })
  );

  const picked = update(
    opened.model,
    Message.ClickedProject({ project: "acme" })
  );

  assert(picked.model.readerOpen).toBe(false);
  assert(names(picked)).toEqual(["PopReaderHistory", "SyncUrlFilters"]);

  const popped = update(picked.model, Message.PoppedHistory());

  assert(popped.commands?.at(0)?.args).toEqual({
    channel: null,
    project: "acme",
  });
});

it("filters with one click on a project pill and back with All", () => {
  scene(
    app,
    given(loaded(projectFeed)),
    expect(role("button", { name: "All 4" })).toHaveAttr(
      "aria-pressed",
      "true"
    ),
    expectAll(all.selector(".filter-pill")).toHaveCount(4),
    click(role("button", { name: "Acme 2" })),
    synced,
    expect(selector(".filter-pill.is-active .project-label")).toHaveText(
      "Acme"
    ),
    expect(role("button", { name: "Inbox 2" })).toExist(),
    expectAll(all.selector(".row")).toHaveCount(2),
    click(role("button", { name: "All 4" })),
    synced,
    expect(role("button", { name: "Inbox 4" })).toExist()
  );
});

it("filters by the reader's channel and clears it from the pill", () => {
  scene(
    app,
    given(loaded(projectFeed)),
    click(selector(`#${domIdOf(acmeGeneral.id)}`)),
    Command.resolve(PushReaderHistory, Message.CompletedDomTask()),
    click(selector(".channel-link")),
    Command.resolve(PopReaderHistory, Message.CompletedDomTask()),
    synced,
    expect(selector(".app")).not.toHaveClass("is-reading"),
    expect(role("button", { name: "Inbox 2" })).toExist(),
    click(role("button", { name: "Clear filter #general" })),
    synced,
    expect(role("button", { name: "Inbox 4" })).toExist()
  );
});

it("offers a way out of a bookmarked project that has no cases", () => {
  scene(
    app,
    given(scoped("nobody", null)),
    expect(text("No incidents match the filter.")).toExist(),
    click(role("button", { name: "Clear filter nobody" })),
    synced,
    expect(role("button", { name: "Inbox 4" })).toExist()
  );
});
