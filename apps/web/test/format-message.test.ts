import { it } from "@effect/vitest";
import {
  all,
  expect,
  expectAll,
  given,
  role,
  scene,
  selector,
} from "foldkit/scene";

import { update } from "../src/client/update.js";
import { view } from "../src/features/app.js";
import { feed, loaded, wise } from "./inbox-fixture.js";

const app = { update, view };

const reading = (text: string) =>
  given(
    loaded({
      ...feed,
      inbox: [
        {
          ...wise,
          messages: [
            { sender: "Eirini", sentAt: "2026-12-01T07:48:00.000Z", text },
          ],
        },
      ],
    })
  );

const body = selector(".message-text");

it("formats the Meta and Google stand-up message", () => {
  scene(
    app,
    reading(
      [
        "<!here> *Meta &amp; Google Stand-up* :wave:",
        "",
        "*Meta* :chart_with_upwards_trend:",
        "• Spend &gt; plan :white_check_mark:",
        "• Pause `ad_set_7` :double_vertical_bar:",
        "*Google*",
        "- See <https://example.com/report?a=1&amp;b=2|the report>",
      ].join("\n")
    ),
    expect(selector(".message-text .msg-mention")).toHaveText("@here"),
    expect(selector(".message-text strong")).toHaveText(
      "Meta & Google Stand-up"
    ),
    expect(body).toContainText("👋"),
    expect(body).toContainText("📈"),
    expectAll(all.selector(".message-text .message-paragraph")).toHaveCount(3),
    expectAll(all.selector(".message-text .message-list")).toHaveCount(2),
    expectAll(all.selector(".message-text li")).toHaveCount(3),
    expect(selector(".message-text li")).toHaveText("Spend > plan ✅"),
    expect(selector(".message-text code")).toHaveText("ad_set_7"),
    expect(role("link", { name: "the report" })).toHaveAttr(
      "href",
      "https://example.com/report?a=1&b=2"
    ),
    expect(role("link", { name: "the report" })).toHaveAttr("target", "_blank"),
    expect(role("link", { name: "the report" })).toHaveAttr(
      "rel",
      "noopener noreferrer"
    )
  );
});

it("links a bare Slack URL and a link inside bold", () => {
  scene(
    app,
    reading("<https://example.com/a_b> *<https://example.com|Site>*"),
    expect(role("link", { name: "https://example.com/a_b" })).toExist(),
    expect(selector(".message-text strong a")).toHaveText("Site")
  );
});

it("shows a mail address as text and never links other schemes", () => {
  scene(
    app,
    reading("It&#39;s <mailto:a@b.example|a@b.example> <ftp://b.example|run>"),
    expect(body).toHaveText("It's a@b.example <ftp://b.example|run>"),
    expect(selector(".message-text a")).toBeAbsent()
  );
});

it("keeps escaped markup as text and decodes entities once", () => {
  scene(
    app,
    reading("&lt;https://example.com&gt; &amp;lt; &quot;ok&quot;"),
    expect(body).toHaveText('<https://example.com> &lt; "ok"'),
    expect(selector(".message-text a")).toBeAbsent()
  );
});

it("leaves unmatched markers, unknown emoji and code content alone", () => {
  scene(
    app,
    reading("2 * 3 * 4 *open :not_an_emoji: 10:30:45 `*x* :wave:`"),
    expect(body).toHaveText(
      "2 * 3 * 4 *open :not_an_emoji: 10:30:45 *x* :wave:"
    ),
    expect(selector(".message-text strong")).toBeAbsent(),
    expect(selector(".message-text code")).toHaveText("*x* :wave:")
  );
});
