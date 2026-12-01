# Triage Brief screen

The home page is the Triage Brief. It is a server-rendered document titled `Triage Brief` that loads the current brief from the same origin and shows four sections: Act now, Waiting on your reply, Clients and Schedule. Each item can be marked done, moved to tomorrow 08:00 Berlin, or archived when it is a mail item, and every mark can be undone. The browser holds no token: the site's own Worker forwards two brief routes to the API Worker and adds the token on the server.

## Sub-features

- `brief-render` serves `/` with the document title `Triage Brief`, the heading `Triage Brief` and a quiet `Loading the brief…` line until data arrives.
- `brief-sections` renders Act now (up to five items and a `+N more` line), Waiting on your reply, one block per configured client (or `Nothing new.`), and Schedule with a `Join` link.
- `brief-sources` collapses healthy sources into `All N sources ok`, which expands on click. A failed source opens a red strip that names it and its reason, and the items stay visible.
- `brief-mark` removes an item at once on `Done`, `Tomorrow` or `Archive`, shows an undo bar, and puts the item back with a red alert when the save fails.
- `brief-keys` moves focus with `j` and `k`, opens with `o`, marks with `e`, `h` and `a`, undoes with `z` and refreshes with `r`.
- `brief-empty` shows `No brief published yet. Runs at 08:00, 12:00, and 16:00 Berlin.` when no run exists.
- `brief-errors` shows a red alert with `Retry` when loading fails, and `Retry archive` when mail archives did not sync.
- `brief-proxy` answers `GET /api/brief/current` and `POST /api/brief/mark` on the site origin and refuses every other `/api/` path with `404`.

## How to get to it (user POV)

- Open https://triage-web.yeoux.net/ in a browser and pass the Cloudflare Access login.
- Open http://127.0.0.1:5173/ after a local launch. The local page renders the shell; the brief routes need the deployed API binding.

## Driving it with curl and a browser

Preconditions:

- The launch in the skill reaches `READY` on port 5173.
- `$ARTIFACTS` is set and empty of a previous `home.html`.
- Live journeys need a Cloudflare Access session in the browser.

- **Load the page.** Run `curl -fsS http://127.0.0.1:5173/ -o "$ARTIFACTS/home.html"`. The command exits `0` and the file is not empty.
- **Check the document title.** Run `grep -o '<title>[^<]*</title>' "$ARTIFACTS/home.html"`. It prints `<title>Triage Brief</title>`.
- **Check the heading.** Run `grep -o '<h1[^>]*>[^<]*</h1>' "$ARTIFACTS/home.html"`. It prints a level-one heading whose text is `Triage Brief`.
- **Check the old copy is gone.** Run `grep -c 'rebuilt on the Rat Stack' "$ARTIFACTS/home.html"`. It prints `0`.
- **Check hydration.** Run `grep -o '<script[^>]*type="module"[^>]*>' "$ARTIFACTS/home.html"`. It prints at least one module script tag.
- **Check the live route.** Run `curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://triage-web.yeoux.net/api/brief/current`. It prints `302` and a `cloudflareaccess.com` login URL when no session cookie is sent.
- **Read the live brief.** In a signed-in browser, open https://triage-web.yeoux.net/. The four section headings appear, or the empty-state line when no run exists. Take a screenshot.
- **Mark and undo.** Click `Done` on one item. It leaves the list and the undo bar shows `Done: <headline>`. Click `Undo` (or press `z`). The item comes back. Use only operator-approved items: these writes change the live brief.
- **Keyboard.** Press `j` twice and `k` once. The highlighted row moves down, down, up.
- **Proof.** Save the screenshots with the feature ID in the file name, and save `{ grep -o '<title>[^<]*</title>' "$ARTIFACTS/home.html"; grep -o '<h1[^>]*>[^<]*</h1>' "$ARTIFACTS/home.html"; } > "$ARTIFACTS/proof-home.txt"`.

## Gotchas

- `pnpm dev` serves `https://triage-web.localhost` through `portless` and needs sudo to trust a local certificate authority. The launch calls vite on port 5173 instead.
- `--strictPort` makes a busy 5173 fail loudly. Without it vite picks a free port and the assertions silently read another app.
- A `302` to `cloudflareaccess.com` proves the Worker is routed behind Access. It does not prove the page renders, because Access answers before the Worker does.
- The server render always shows the loading line. The brief arrives from the browser's first request, so curl never sees item text.
- Sending `Accept: application/json` to `/api/brief/current` returns `404` from the page host. Browsers send `*/*`, which works.
- Mark journeys write to the live brief. Undo every mark you make.
- Follow the shared conventions in `features/README.md` rather than inventing a local one.
