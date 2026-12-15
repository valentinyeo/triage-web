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

interface SuperhumanThread {
  readonly account: string;
  readonly pathAndSearch: string;
  readonly threadId: string;
}

const archivePath =
  /^\/archives\/(?<channel>[A-Z0-9]+)\/p(?<sec>\d{10})(?<frac>\d{6})$/u;

const superhumanThreadPath =
  /^\/(?<account>[^/]+)\/thread\/(?<threadId>[^/]+)$/u;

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

const superhumanThread = (parsed: URL): SuperhumanThread | null => {
  if (parsed.host !== "mail.superhuman.com") {
    return null;
  }

  const match = superhumanThreadPath.exec(parsed.pathname);
  const account = match?.groups?.account;
  const threadId = match?.groups?.threadId;

  if (
    account === undefined ||
    threadId === undefined ||
    account.length === 0 ||
    threadId.length === 0
  ) {
    return null;
  }

  return {
    account,
    pathAndSearch: `${parsed.pathname}${parsed.search}`,
    threadId,
  };
};

const decodeAccount = (account: string): string => {
  try {
    return decodeURIComponent(account);
  } catch {
    return account;
  }
};

const gmailFallback = (link: SuperhumanThread): string => {
  const account = decodeAccount(link.account);
  const thread = `#all/${encodeURIComponent(link.threadId)}`;

  if (account.includes("@")) {
    return `https://mail.google.com/mail/?authuser=${encodeURIComponent(account)}${thread}`;
  }

  return `https://mail.google.com/mail/${thread}`;
};

const superhumanIntent = (parsed: URL, link: SuperhumanThread): string =>
  `intent://${parsed.host}${link.pathAndSearch}#Intent;scheme=https;package=com.superhuman.mail;S.browser_fallback_url=${encodeURIComponent(gmailFallback(link))};end`;

export const detectOpenPlatform = (): OpenPlatform =>
  /android/iu.test(globalThis.navigator?.userAgent ?? "") ? "android" : "other";

export const isAndroidIntentUrl = (url: string): boolean =>
  url.startsWith("intent://");

export const resolveOpenUrl = (url: string, platform: OpenPlatform): string => {
  const parsed = parseUrl(url);

  if (parsed === null) {
    return url;
  }

  const mail = superhumanThread(parsed);

  if (mail !== null) {
    return platform === "other" ? url : superhumanIntent(parsed, mail);
  }

  const link = slackLink(parsed);

  if (link === null) {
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
