import { Option } from "effect";
import type { Html, HtmlBuilder } from "foldkit/html";

import {
  availableProjects,
  channelLabel,
  inboxTotal,
  isScoped,
} from "../client/inbox.js";
import type { ProjectOption } from "../client/inbox.js";
import { Message } from "../client/message.js";
import type { AppMessage } from "../client/message.js";
import type { AppModel } from "../client/model.js";
import { projectKey } from "../client/url-filter.js";
import { projectBadge } from "./project-badge.js";

const pillClass = (isActive: boolean): string =>
  isActive ? "filter-pill is-active" : "filter-pill";

const countView = (count: number, h: HtmlBuilder<AppMessage>): Html =>
  h.span([h.Class("filter-pill-count")], [String(count)]);

const allPill = (model: AppModel, h: HtmlBuilder<AppMessage>): Html => {
  const isActive = !isScoped(model);

  return h.keyed("button")(
    "all",
    [
      h.Type("button"),
      h.Class(pillClass(isActive)),
      h.AriaPressed(isActive ? "true" : "false"),
      h.OnClick(Message.ClickedProject({ project: null })),
    ],
    ["All", " ", countView(inboxTotal(model), h)]
  );
};

const projectPill = (
  project: ProjectOption,
  isActive: boolean,
  h: HtmlBuilder<AppMessage>
): Html =>
  h.keyed("button")(
    `project:${project.key}`,
    [
      h.Type("button"),
      h.Class(pillClass(isActive)),
      h.AriaPressed(isActive ? "true" : "false"),
      h.OnClick(Message.ClickedProject({ project: project.key })),
    ],
    [projectBadge(project.badge, h), " ", countView(project.inboxCount, h)]
  );

const removablePill = (
  key: string,
  label: string,
  message: AppMessage,
  h: HtmlBuilder<AppMessage>
): Html =>
  h.keyed("button")(
    key,
    [
      h.Type("button"),
      h.Class(pillClass(true)),
      h.AriaLabel(`Clear filter ${label}`),
      h.OnClick(message),
    ],
    [label, " ", h.span([h.AriaHidden(true)], ["×"])]
  );

export const filterBar = (
  model: AppModel,
  h: HtmlBuilder<AppMessage>
): Html => {
  const projects = availableProjects(model);

  if (
    Option.isNone(model.feed) ||
    (projects.length === 0 && !isScoped(model))
  ) {
    return h.empty;
  }

  const activeKey = Option.getOrNull(
    model.projectFilter.pipe(Option.map(projectKey))
  );

  const isListed = projects.some((project) => project.key === activeKey);

  return h.nav(
    [h.Class("filter-bar"), h.AriaLabel("Inbox filters")],
    [
      allPill(model, h),
      Option.match(model.channelFilter, {
        onNone: () => h.empty,
        onSome: (channel) =>
          removablePill(
            "channel",
            channelLabel(model, channel),
            Message.ClickedChannel({ channel }),
            h
          ),
      }),
      activeKey === null || isListed
        ? h.empty
        : removablePill(
            "unlisted-project",
            activeKey,
            Message.ClickedProject({ project: activeKey }),
            h
          ),
      ...projects.map((project) =>
        projectPill(project, project.key === activeKey, h)
      ),
    ]
  );
};
