import type {
  BriefItem,
  BriefMark,
  BriefSlot,
  BriefSourceKind,
  CurrentBriefView,
} from "@triage-web/core/brief/model";
import { DateTime, Option } from "effect";

const berlin = "Europe/Berlin";

const mailPrefix = "mail:";

const morningHour = 8;

const publishedFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  month: "short",
  timeZone: berlin,
  weekday: "short",
});

export const slotLabels = {
  evening: "Evening brief",
  manual: "Manual brief",
  midday: "Midday brief",
  morning: "Morning brief",
} satisfies Record<BriefSlot, string>;

export const sourceLabels = {
  calendar: "Calendar",
  mail: "Mail",
  slack: "Slack",
  whatsapp: "WhatsApp",
} satisfies Record<BriefSourceKind, string>;

const isVisible = (hidden: readonly string[]) => (item: BriefItem) =>
  !hidden.includes(item.id);

export const withoutHidden = (
  brief: CurrentBriefView,
  hidden: readonly string[]
): CurrentBriefView => ({
  ...brief,
  actNow: brief.actNow.filter(isVisible(hidden)),
  clients: brief.clients.map((section) => ({
    client: section.client,
    items: section.items.filter(isVisible(hidden)),
  })),
  needsReply: brief.needsReply.filter(isVisible(hidden)),
  schedule: brief.schedule.filter(isVisible(hidden)),
});

export const orderedItems = (brief: CurrentBriefView): readonly BriefItem[] => [
  ...brief.actNow,
  ...brief.needsReply,
  ...brief.clients.flatMap((section) => section.items),
  ...brief.schedule,
];

export const neighbourOf = (
  items: readonly BriefItem[],
  itemId: string
): Option.Option<BriefItem> => {
  const index = items.findIndex((item) => item.id === itemId);

  if (index === -1) {
    return Option.none();
  }

  return Option.orElse(Option.fromNullishOr(items.at(index + 1)), () =>
    index === 0 ? Option.none() : Option.fromNullishOr(items.at(index - 1))
  );
};

export const canArchive = (item: BriefItem) =>
  item.id.startsWith(mailPrefix) && item.account.trim() !== "";

export const pendingArchives = (
  brief: CurrentBriefView,
  hidden: readonly string[]
): readonly BriefMark[] =>
  brief.failedArchives.filter(
    (mark) =>
      !hidden.includes(mark.itemId) &&
      mark.account !== null &&
      mark.account.trim() !== ""
  );

const encodeCharacter = (character: string) =>
  `_${character.codePointAt(0)?.toString(16) ?? "0"}_`;

export const domIdOf = (itemId: string) =>
  `brief-item-${itemId.replaceAll(/[^\dA-Za-z-]/gu, encodeCharacter)}`;

export const tomorrowMorningIso = (nowMillis: number) =>
  DateTime.makeZoned(nowMillis, { timeZone: berlin }).pipe(
    Option.map((now) =>
      DateTime.formatIso(
        DateTime.setParts(
          DateTime.add(DateTime.startOf(now, "day"), { days: 1 }),
          {
            hour: morningHour,
          }
        )
      )
    )
  );

export const formatPublished = (iso: string) =>
  DateTime.make(iso).pipe(
    Option.map((published) =>
      publishedFormat.format(DateTime.toDateUtc(published))
    ),
    Option.getOrElse(() => iso)
  );

export const plural = (count: number, singular: string, many: string) =>
  `${count} ${count === 1 ? singular : many}`;
