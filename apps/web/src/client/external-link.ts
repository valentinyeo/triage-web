import { Schema } from "effect";

export const OpenPlatformSchema = Schema.Literals(["android", "other"]);

export type OpenPlatform = typeof OpenPlatformSchema.Type;

interface SlackLink {
  readonly channel: string;
  readonly host: string;
  readonly messageTs: string;
  readonly pathAndSearch: string;
  readonly threadTs: string | null;
}

const archivePath =
  /^\/archives\/(?<channel>[A-Z0-9]+)\/p(?<sec>\d{10})(?<frac>\d{6})$/u;

const teamPattern = /^T[A-Z0-9]+$/u;

const parseUrl = (url: string): URL | null => {
  try {
    return new URL(url);
  } catch {
    return null;
  }
};

const fragmentParam = (url: string, name: string): string | null => {
  const hashIndex = url.indexOf("#");

  if (hashIndex === -1) {
    return null;
  }

  return new URLSearchParams(url.slice(hashIndex + 1)).get(name);
};

const stripTeamFragment = (url: string): string => {
  const hashIndex = url.indexOf("#");

  if (hashIndex === -1 || fragmentParam(url, "team") === null) {
    return url;
  }

  return url.slice(0, hashIndex);
};

const teamParam = (parsed: URL, url: string): string | null => {
  const value = parsed.searchParams.get("team") ?? fragmentParam(url, "team");

  return value === null || !teamPattern.test(value) ? null : value;
};

const knownTeam = (host: string): string | null => {
  switch (host) {
    case "arvinsroombaybella.slack.com": {
      return "T075LKWRMU0";
    }

    case "hypertasks.slack.com": {
      return "T05GVE0N9FX";
    }

    case "innebyferal.slack.com": {
      return "T41T937Q9";
    }

    case "yeoux.slack.com": {
      return "T0C9S20LW";
    }

    default: {
      return null;
    }
  }
};

const slackLink = (parsed: URL): SlackLink | null => {
  const match = archivePath.exec(parsed.pathname);
  const channel = match?.groups?.channel;
  const sec = match?.groups?.sec;
  const frac = match?.groups?.frac;

  if (
    !parsed.host.endsWith(".slack.com") ||
    channel === undefined ||
    sec === undefined ||
    frac === undefined
  ) {
    return null;
  }

  return {
    channel,
    host: parsed.host,
    messageTs: `${sec}.${frac}`,
    pathAndSearch: `${parsed.pathname}${parsed.search}`,
    threadTs: parsed.searchParams.get("thread_ts"),
  };
};

const channelIntent = (
  link: SlackLink,
  team: string,
  fallback: string
): string => {
  const threadTs = link.threadTs === null ? "" : `&thread_ts=${link.threadTs}`;

  return `intent://channel?team=${team}&id=${link.channel}&message=${link.messageTs}${threadTs}#Intent;scheme=slack;package=com.Slack;S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
};

const httpsIntent = (link: SlackLink, fallback: string): string =>
  `intent://${link.host}${link.pathAndSearch}#Intent;scheme=https;package=com.Slack;S.browser_fallback_url=${encodeURIComponent(fallback)};end`;

export const detectOpenPlatform = (): OpenPlatform =>
  /android/iu.test(globalThis.navigator?.userAgent ?? "") ? "android" : "other";

export const isAndroidIntentUrl = (url: string): boolean =>
  url.startsWith("intent://");

export const resolveOpenUrl = (url: string, platform: OpenPlatform): string => {
  const parsed = parseUrl(url);
  const link = parsed === null ? null : slackLink(parsed);

  if (parsed === null || link === null) {
    return url;
  }

  const fallback = stripTeamFragment(url);

  if (platform === "other") {
    return fallback;
  }

  const team = teamParam(parsed, url) ?? knownTeam(link.host);

  if (team === null) {
    return httpsIntent(link, fallback);
  }

  return channelIntent(link, team, fallback);
};
