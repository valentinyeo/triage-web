# Home page

The home page is the only screen triage-web serves today. It is a server-rendered document titled `Triage`, with a level-one heading that reads `Triage` and one line saying the inbox app is being rebuilt on the Rat Stack. The client bundle hydrates the same markup.

## Sub-features

- `home-render` serves the shell at `/` with the document title `Triage`.
- `home-heading` renders the heading `Triage` as the page's level-one text.
- `home-copy` renders the line about the rebuild on the Rat Stack.
- `home-hydrate` ships a module script that hydrates the same markup in the browser.
- `home-live` serves the same document from the deployed Worker once Access lets a session through.

## How to get to it (user POV)

- Open https://triage-web.yeoux.net/ in a browser and pass the Cloudflare Access login.
- Open http://127.0.0.1:5173/ after a local launch.

## Driving it with curl

Preconditions:

- The launch in the skill reaches `READY` on port 5173.
- `$ARTIFACTS` is set and empty of a previous `home.html`.
- The doctor check prints the `Triage` title.

- **Load the page.** Run `curl -fsS http://127.0.0.1:5173/ -o "$ARTIFACTS/home.html"`. The command exits `0` and the file is not empty.
- **Check the document title.** Run `grep -o '<title>[^<]*</title>' "$ARTIFACTS/home.html"`. It prints `<title>Triage</title>`.
- **Check the heading.** Run `grep -o '<h1[^>]*>[^<]*</h1>' "$ARTIFACTS/home.html"`. It prints a level-one heading whose text is `Triage`.
- **Check the copy.** Run `grep -c 'rebuilt on the Rat Stack' "$ARTIFACTS/home.html"`. It prints `1`.
- **Check hydration.** Run `grep -o '<script[^>]*type="module"[^>]*>' "$ARTIFACTS/home.html"`. It prints at least one module script tag, which is the client entry.
- **Check the live route.** Run `curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://triage-web.yeoux.net/`. It prints `302` and a `cloudflareaccess.com` login URL when no session cookie is sent.
- **Proof.** Run `{ grep -o '<title>[^<]*</title>' "$ARTIFACTS/home.html"; grep -o '<h1[^>]*>[^<]*</h1>' "$ARTIFACTS/home.html"; grep -c 'rebuilt on the Rat Stack' "$ARTIFACTS/home.html"; } > "$ARTIFACTS/proof-home.txt"`. The file holds the title, heading and copy count, and `home.html` stays beside it after cleanup.

## Gotchas

- `pnpm dev` serves `https://triage-web.localhost` through `portless` and needs sudo to trust a local certificate authority. The launch calls vite on port 5173 instead.
- `--strictPort` makes a busy 5173 fail loudly. Without it vite picks a free port and the assertions silently read another app.
- A `302` to `cloudflareaccess.com` proves the Worker is routed behind Access. It does not prove the page renders, because Access answers before the Worker does.
- The page has no controls. Assert on the document; a click journey waits for the first interactive feature.
- The heading text comes from the app's initial state, so a change to the shell must keep the title and the heading in step.
- Follow the shared conventions in `features/README.md` rather than inventing a local one.
