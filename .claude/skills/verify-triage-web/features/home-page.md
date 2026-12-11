# Ranked inbox screen

The home page is the ranked all-incidents inbox. It is a server-rendered document titled `Triage` that loads `GET /api/inbox/feed` from the same origin. On screens wider than 900px, except portrait screens up to 1050px, it is a split view: a ranked list on the left grouped into Now, Soon and FYI, and a reader on the right. At 900px and below, and on portrait screens up to 1050px, it is a single-column phone layout: the page scrolls natively, the topbar stacks with the filter on its own row, each row shows `Archive` and `Defer` under its preview, the key bar and key hints are hidden, and opening an incident shows the reader with a `← Back` button (accessible name `Back`). Touch screens hide the key bar and key hints at every width. The browser holds no token: the site's own Worker forwards the inbox and mark routes to the API Worker and adds the token on the server.

## Sub-features

- `inbox-render` serves `/` with the document title `Triage`, the heading `Triage`, the tabs, the filter box and a quiet `Loading incidents…` line until data arrives.
- `inbox-tabs` shows `Inbox <n>`, `Deferred <n>` and `Archived <n>`. Deferred and Archived rows offer `Restore` and the reader offers `Restore to Inbox`. An archived or done case returns to Inbox by itself once a newer message arrives after the mark was saved.
- `inbox-list` groups the Inbox under `NOW`, `SOON` and `FYI` with counts and omits empty groups. When `NOW` or `SOON` has incidents and no filter is active, `FYI` starts collapsed as a full-width toggle button (`aria-expanded="false"`) showing `FYI` and its count, and hides its rows until clicked. Typing a filter or having zero `NOW` and `SOON` incidents expands `FYI` automatically. Each row shows a priority dot, the incident number in monospace (`INC-42`), source, sender (left out when it repeats the headline, as in a WhatsApp DM), age, bold headline, one line of the latest message text and one muted line of why, with `Archive` and `Defer` on hover or selection. A footer shows `Cleared N low-priority items` when the ranker auto-cleared any.
- `inbox-reader` shows a `INC-N` copy button above the headline, then the headline, source, account, sender and time, the tier pills `1 Now`, `2 Soon`, `3 FYI`, `4 Noise` with the score, the `Why ranked #n` card (with the user rule when one applied) and the message thread with sender, time and full text per message. On a case grouped from more than one channel or thread, each message carries a small muted channel pill beside the sender (`#cro`, `Mail · <subject>`, `WhatsApp · <subject>`); a single-channel thread shows no pill. A todo copy of a Slack message sent in the same second, or the same text sent twice in the same second, shows once. The sender is left out of the meta line when it repeats the headline. An incident with no captured text says `No message text captured for this item.`
- `inbox-open` makes `Open` a real link to the case's original message. On Android, in Chrome or the installed app, a Slack case opens on that thread in the installed Slack app and no blank browser tab is left behind. On desktop, and for every other source, it opens in a new tab. `o` and `Enter` do the same as the link.
- `inbox-back` keeps Android back swipe and the browser Back button inside the app. Opening a case pushes one history entry, so Back returns to the inbox instead of closing the tab or leaving the installed app. Stepping to another case while the reader is open keeps that one entry, so one Back always returns straight to the list. Closing the reader with `← Back` or a tab uses that entry, and Back while the list is showing leaves the app as usual.
- `inbox-tier` moves an incident at once when a pill is clicked or `1` to `4` is pressed. `4 Noise` moves it to Archived. A bar then offers `Always <Tier> for <sender>` (or `Always mute <sender>`) and `Just once`.
- `inbox-rules` hides the `Rules` button in the top bar while there are zero saved rules and zero recent corrections (unless the drawer is already open). Once a rule or correction exists, `Rules` opens a drawer listing every rule with `Remove`, plus the latest tier corrections.
- `inbox-filter` narrows the list by incident number, headline, sender, source, why and message text, so `INC-42` or `42` finds that case, and auto-expands matching `FYI` rows. `/` focuses it, `Escape` clears it, and shortcuts are ignored while typing.
- `inbox-keys` uses `j`/`k` to move across visible rows (skipping collapsed `FYI` rows), `1`-`4` for tiers, `e` to archive or restore, `h` to defer to tomorrow 08:00 Berlin, `o` or `Enter` to open, `c` to copy the incident number, `z` to undo and `r` to refresh.
- `inbox-copy-id` gives every case one permanent number, `INC-1`, `INC-2` and so on, saved in D1 the first time the feed sees the case. The number never changes when new cases arrive or ranks move. Clicking the reader's number button or pressing `c` copies `INC-N` to the clipboard and the button reads `Copied` until another incident is selected. A failed copy shows the red alert `Couldn't copy incident number.`.
- `inbox-undo` shows a toast after archive, defer or tier change with `Undo`, enabled once the save lands. A failed save puts the incident back with a red alert.
- `inbox-sources` collapses healthy sources into `N sources ok`. A failed source turns it red and opens a red bar naming every failing source and its reason.
- `inbox-install` makes the site an installable app. Every page links `/manifest.webmanifest` with `crossorigin="use-credentials"`, sets one viewport tag with `viewport-fit=cover`, light (`#ffffff`) and dark (`#09090b`) `theme-color` tags, the Apple web app tags titled `Triage`, `/apple-touch-icon.png` and `/icon.svg`. The manifest names the app `Triage`, opens `/` in `standalone` mode and lists `/icon-192.png`, `/icon-512.png` and the maskable `/icon-maskable-512.png`. `/sw.js` registers after load in production builds and passes same-origin `GET` requests outside `/api/` straight to the network without caching anything. Android Chrome offers `Install app` and iOS Safari offers `Add to Home Screen` with the Triage icon; the installed app opens without browser chrome and keeps content clear of the notch and home indicator.
- `inbox-proxy` answers `GET /api/inbox/feed`, `POST /api/inbox/tier`, `POST /api/inbox/rule/delete`, `GET /api/brief/current` and `POST /api/brief/mark` on the site origin and refuses every other `/api/` path with `404`.

## How to get to it (user POV)

- Open https://triage-web.yeoux.net/ in a browser and pass the Cloudflare Access login.
- Open http://127.0.0.1:5173/ after a local launch. The local page renders the shell; the inbox routes need the deployed API binding.

## Driving it with curl and a browser

Preconditions:

- The launch in the skill reaches `READY` on port 5173.
- `$ARTIFACTS` is set and empty of a previous `home.html`.
- Live journeys need a Cloudflare Access session in the browser.

- **Load the page.** Run `curl -fsS http://127.0.0.1:5173/ -o "$ARTIFACTS/home.html"`. The command exits `0` and the file is not empty.
- **Check the document title.** Run `grep -o '<title>[^<]*</title>' "$ARTIFACTS/home.html"`. It prints `<title>Triage</title>`.
- **Check the heading.** Run `grep -o '<h1[^>]*>[^<]*</h1>' "$ARTIFACTS/home.html"`. It prints a level-one heading whose text is `Triage`.
- **Check hydration.** Run `grep -o '<script[^>]*type="module"[^>]*>' "$ARTIFACTS/home.html"`. It prints at least one module script tag.
- **Check the live route.** Run `curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://triage-web.yeoux.net/api/inbox/feed`. It prints `302` and a `cloudflareaccess.com` login URL when no session cookie is sent.
- **Read the live inbox.** In a signed-in browser, open https://triage-web.yeoux.net/. The Now, Soon and FYI groups appear with the top incident open in the reader. Take a screenshot at full width and one at 390px wide.
- **Tier and undo.** Select an operator-approved incident, press `3`. It moves under FYI and the rule bar shows `Moved to FYI.`. Click `Just once`, then press `z`. It returns to its group.
- **Keyboard.** Press `j` twice and `k` once. The selected row moves down, down, up, and the reader follows.
- **Back from the reader.** On an Android phone in Chrome or the installed app, tap a case, then swipe back or press the system Back button. The list returns with the reader closed and the app stays open; a second Back leaves the app. Repeat on desktop with the browser Back button. Then tap a case, press `← Back`, and check the history entry is spent, so one Back from the list leaves the page instead of reopening the same case.
- **Copy the incident number.** Note the `INC-N` on the selected row, click the matching button in the reader and paste into the filter box. The button reads `Copied`, the list narrows to that one case, and reloading the page shows the same number on the same case.
- **Open a Slack case on Android.** Sign in at https://triage-web.yeoux.net/ in Chrome on an Android phone with the Slack app installed, select a Slack case and tap `Open`. Slack opens on that thread, the reader stays in Triage behind it, and Chrome leaves no blank tab behind. Repeat with `o` pressed on a hardware keyboard.
- **Check the install tags.** Run `grep -c 'name="viewport"' "$ARTIFACTS/home.html"` and `grep -o '<link rel="manifest"[^>]*>' "$ARTIFACTS/home.html"`. The first prints `1`; the second prints the manifest link with `crossorigin="use-credentials"`.
- **Install the app.** On an Android phone in Chrome, sign in at https://triage-web.yeoux.net/, open the menu and choose `Install app`. The home screen shows the dark Triage tile with the red dot, and opening it shows the inbox without the address bar. Take a screenshot of the home screen icon and of the open app.
- **Proof.** Save the screenshots with the feature ID in the file name, and save `{ grep -o '<title>[^<]*</title>' "$ARTIFACTS/home.html"; grep -o '<h1[^>]*>[^<]*</h1>' "$ARTIFACTS/home.html"; } > "$ARTIFACTS/proof-home.txt"`.

## Gotchas

- `pnpm dev` serves `https://triage-web.localhost` through `portless` and needs sudo to trust a local certificate authority. The launch calls vite on port 5173 instead.
- `--strictPort` makes a busy 5173 fail loudly. Without it vite picks a free port and the assertions silently read another app.
- A `302` to `cloudflareaccess.com` proves the Worker is routed behind Access. It does not prove the page renders, because Access answers before the Worker does.
- The server render always shows the loading line. The feed arrives from the browser's first request, so curl never sees incident text.
- The feed reads the latest `inbox_batches` run first and falls back to the latest brief run only when no batch exists.
- Tier, rule and archive journeys write live data. Undo every change and remove every rule you make.
- The site sits behind Cloudflare Access, so the manifest link must carry `crossorigin="use-credentials"`. Without it Chrome fetches the manifest without the Access cookie, gets the login redirect and never offers `Install app`.
- Files in `apps/web/public/` are served by Cloudflare static assets before the Worker runs, so `/manifest.webmanifest`, `/sw.js` and the icons never reach the server render or the `/api/` proxy. The local launch serves them from the same folder.
- Follow the shared conventions in `features/README.md` rather than inventing a local one.
