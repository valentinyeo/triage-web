import type { InboxData } from "../inbox/contracts.js";
import type { ProjectBadge } from "./model.js";

const hexColor = /^#[0-9a-f]{3,8}$/iu;

const iconPrefixes = [
  "data:image/svg+xml;base64,",
  "data:image/png;base64,",
] as const;

const lookupKey = (value: string) => value.trim().toLowerCase();

const projectLabel = (value: string | undefined): string | null => {
  const label = value?.trim() ?? "";

  return label === "" || lookupKey(label) === "other" ? null : label;
};

const safeHex = (value: string | null | undefined): string | null => {
  const color = value?.trim() ?? "";

  return hexColor.test(color) ? color : null;
};

const safeIcon = (value: string | null | undefined): string | null => {
  const icon = value?.trim() ?? "";

  return iconPrefixes.some((prefix) => icon.startsWith(prefix)) ? icon : null;
};

export type ProjectResolver = (
  account: string,
  tag?: string
) => ProjectBadge | null;

export const projectResolver = (
  data: Pick<InboxData, "account_tags" | "tag_badges">
): ProjectResolver => {
  const accountTags = new Map(
    Object.entries(data.account_tags ?? {}).map(([account, tag]) => [
      lookupKey(account),
      tag,
    ])
  );

  const badges = new Map(
    Object.entries(data.tag_badges ?? {}).map(([tag, badge]) => [
      lookupKey(tag),
      badge,
    ])
  );

  return (account, tag) => {
    const label =
      projectLabel(tag) ?? projectLabel(accountTags.get(lookupKey(account)));

    if (label === null) {
      return null;
    }

    const badge = badges.get(lookupKey(label));

    return {
      bg: safeHex(badge?.bg),
      fg: safeHex(badge?.fg),
      icon: safeIcon(badge?.icon),
      label,
    };
  };
};
