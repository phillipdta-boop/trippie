# Trippie setup

Live app: https://phillipdta-boop.github.io/trippie/  
Relay: https://trippie-relay.phillip-d-ta.workers.dev

Trippie has two parts:

- **The app** (`pwa/`): a web app published on GitHub Pages that you install on your phone.
- **The relay** (`worker/`): a Cloudflare Worker that holds your TfNSW key and passes live data to the app. The key never goes into the app or into git.

## One-time setup

1. **TfNSW key.**
   - On opendata.transport.nsw.gov.au, open your profile icon, choose API Tokens, then Create API Token.
   - Keep the token somewhere safe. Never paste it into chat or commit it.
2. **Cloudflare.** Create a free account, then run these in a terminal:
   ```powershell
   cd "A:\Claude Code\transit-app\worker"
   npx.cmd wrangler login
   npx.cmd wrangler secret put TFNSW_KEY
   npx.cmd wrangler deploy
   ```
   - When `secret put` asks for the value, paste your token.
   - `deploy` prints a URL like `https://trippie-relay.<you>.workers.dev`. Put that URL in `DEFAULT_RELAY` in `pwa/js/core.js`.
3. **Train and Metro map.** Build the real network map once. Run it again when a new line opens.
   ```powershell
   $env:TFNSW_KEY = '<your token>'; node tools/build-network.js; Remove-Item Env:TFNSW_KEY
   ```
   It writes `pwa/data/network.json`, which contains no key.
4. **Publish the app.**
   - Push to the `main` branch of the GitHub repo.
   - Set the repo's Pages source to **GitHub Actions**.
   - The app is then at `https://phillipdta-boop.github.io/trippie/`.
5. **Install on iPhone.**
   - Open the app URL in Safari.
   - Tap Share, then Add to Home Screen.

## Shipping updates

- **App changes:**
  1. Run `npm run build`. It stamps a new version, so installed copies update themselves.
  2. Commit, then push to `main`.
  3. If the Actions tab shows no new "Publish app" run, start it: `gh workflow run pages.yml --ref main`.
- **Relay changes:**
  1. Run `npm --prefix worker test`.
  2. In `worker/`, run `npx.cmd wrangler deploy`.
- **Tests:** `npm run test:all`.

## Local testing without a key

```powershell
node tools/mock-relay.js
```

```powershell
node tools/serve.js 5173
```

Open `http://localhost:5173/?relay=http://localhost:8787`. The mock relay fakes one line from Strathfield to Wynyard, with delays, a cancellation, alerts and moving trains.
