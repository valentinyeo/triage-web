import type { ProjectBadge } from "@triage-web/core/ranked/model";
import type { Html, HtmlBuilder } from "foldkit/html";

import type { AppMessage } from "../client/message.js";

const toneCount = 6;

const toneOf = (label: string): number => {
  let total = 0;

  for (const character of label.toLowerCase()) {
    total += character.codePointAt(0) ?? 0;
  }

  return total % toneCount;
};

const projectMark = (project: ProjectBadge, h: HtmlBuilder<AppMessage>): Html =>
  project.icon === null
    ? h.span(
        [
          h.Class(`project-monogram is-tone-${toneOf(project.label)}`),
          h.AriaHidden(true),
        ],
        [project.label.slice(0, 1).toUpperCase()]
      )
    : h.img([
        h.Class("project-icon"),
        h.Src(project.icon),
        h.Alt(""),
        h.Width("16"),
        h.Height("16"),
      ]);

export const projectBadge = (
  project: ProjectBadge | null,
  h: HtmlBuilder<AppMessage>
): Html =>
  project === null
    ? h.empty
    : h.span(
        [h.Class("project-badge")],
        [
          projectMark(project, h),
          h.span([h.Class("project-label")], [project.label]),
        ]
      );
