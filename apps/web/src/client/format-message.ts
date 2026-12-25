import type { Html, HtmlBuilder } from "foldkit/html";

import type { AppMessage } from "./message.js";

type Inline = Html | string;

interface Block {
  readonly isList: boolean;
  readonly lines: string[];
}

const entities = new Map([
  ["&#39;", "'"],
  ["&amp;", "&"],
  ["&gt;", ">"],
  ["&lt;", "<"],
  ["&nbsp;", " "],
  ["&quot;", '"'],
]);

const mentions = new Map([
  ["!channel", "@channel"],
  ["!everyone", "@everyone"],
  ["!here", "@here"],
]);

const emoji = new Map([
  [":+1:", "👍"],
  [":-1:", "👎"],
  [":100:", "💯"],
  [":bell:", "🔔"],
  [":bulb:", "💡"],
  [":calendar:", "📅"],
  [":chart_with_upwards_trend:", "📈"],
  [":check:", "✅"],
  [":clap:", "👏"],
  [":double_vertical_bar:", "⏸️"],
  [":eyes:", "👀"],
  [":fire:", "🔥"],
  [":grimacing:", "😬"],
  [":heart:", "❤️"],
  [":heavy_check_mark:", "✔️"],
  [":hourglass:", "⌛"],
  [":hourglass_flowing_sand:", "⏳"],
  [":memo:", "📝"],
  [":moneybag:", "💰"],
  [":point_right:", "👉"],
  [":pray:", "🙏"],
  [":pushpin:", "📌"],
  [":question:", "❓"],
  [":raised_hands:", "🙌"],
  [":rocket:", "🚀"],
  [":slightly_smiling_face:", "🙂"],
  [":smile:", "😄"],
  [":sparkles:", "✨"],
  [":star:", "⭐"],
  [":sweat_smile:", "😅"],
  [":tada:", "🎉"],
  [":thinking_face:", "🤔"],
  [":thumbsup:", "👍"],
  [":warning:", "⚠️"],
  [":wave:", "👋"],
  [":white_check_mark:", "✅"],
  [":x:", "❌"],
]);

const entityPattern = /&(?:#39|amp|gt|lt|nbsp|quot);/gu;

const emojiPattern = /(?<!\d):[\w+-]+:(?!\d)/gu;

const atomPattern = /`(?<code>[^`]+)`|<(?<token>[^<>]+)>/gu;

const inlinePattern =
  /`(?<code>[^`]+)`|<(?<token>[^<>]+)>|(?<![\p{L}\p{N}*])\*(?<bold>(?!\s)(?:`[^`]+`|<[^<>]+>|[^*<`])+)(?<!\s)\*(?![\p{L}\p{N}*])/gu;

const bulletPattern = /^\s*[•*-]\s+(?<item>\S.*)$/u;

const webUrlPattern = /^https?:\/\/\S+$/iu;

const mailPrefix = "mailto:";

const decodeEntities = (text: string): string =>
  text.replaceAll(entityPattern, (entity) => entities.get(entity) ?? entity);

const plainText = (text: string): string =>
  decodeEntities(
    text.replaceAll(emojiPattern, (code) => emoji.get(code) ?? code)
  );

const splitInline = (
  text: string,
  pattern: RegExp,
  viewOf: (match: RegExpExecArray) => Inline
): readonly Inline[] => {
  const parts: Inline[] = [];
  let cursor = 0;

  for (const match of text.matchAll(pattern)) {
    parts.push(plainText(text.slice(cursor, match.index)), viewOf(match));
    cursor = match.index + match[0].length;
  }

  parts.push(plainText(text.slice(cursor)));

  return parts;
};

const tokenView = (token: string, h: HtmlBuilder<AppMessage>): Inline => {
  const divider = token.indexOf("|");
  const target = divider === -1 ? token : token.slice(0, divider);
  const label = divider === -1 ? "" : token.slice(divider + 1).trim();
  const mention = mentions.get(target);

  if (mention !== undefined) {
    return h.span([h.Class("msg-mention")], [mention]);
  }

  if (target.startsWith(mailPrefix)) {
    return decodeEntities(
      label === "" ? target.slice(mailPrefix.length) : label
    );
  }

  if (!webUrlPattern.test(target)) {
    return decodeEntities(`<${token}>`);
  }

  const href = decodeEntities(target);

  return h.a(
    [h.Href(href), h.Target("_blank"), h.Rel("noopener noreferrer")],
    [label === "" ? href : plainText(label)]
  );
};

const atomView = (
  match: RegExpExecArray,
  h: HtmlBuilder<AppMessage>
): Inline => {
  const code = match.groups?.code;
  const token = match.groups?.token;

  if (code !== undefined) {
    return h.code([], [decodeEntities(code)]);
  }

  return token === undefined ? match[0] : tokenView(token, h);
};

const lineView = (
  line: string,
  h: HtmlBuilder<AppMessage>
): readonly Inline[] =>
  splitInline(line, inlinePattern, (match) => {
    const bold = match.groups?.bold;

    return bold === undefined
      ? atomView(match, h)
      : h.strong(
          [],
          splitInline(bold, atomPattern, (atom) => atomView(atom, h))
        );
  });

const blocksOf = (text: string): readonly Block[] => {
  const blocks: Block[] = [];

  for (const line of text.split(/\r?\n/u)) {
    const item = bulletPattern.exec(line)?.groups?.item;
    const last = blocks.at(-1);

    if (item === undefined) {
      blocks.push({ isList: false, lines: [line] });
    } else if (last !== undefined && last.isList) {
      last.lines.push(item);
    } else {
      blocks.push({ isList: true, lines: [item] });
    }
  }

  return blocks.filter((block) =>
    block.lines.some((line) => line.trim() !== "")
  );
};

export const formatMessageBody = (
  text: string,
  h: HtmlBuilder<AppMessage>
): readonly Html[] =>
  blocksOf(text).map((block) =>
    block.isList
      ? h.ul(
          [h.Class("message-list")],
          block.lines.map((line) => h.li([], lineView(line, h)))
        )
      : h.p(
          [h.Class("message-paragraph")],
          block.lines.flatMap((line) => lineView(line, h))
        )
  );
