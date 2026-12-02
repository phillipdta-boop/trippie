# Trippie — personal Sydney transport app (design)

Date: 2026-12-02
Status: approved 2026-12-02

## Intent / why

The user pays for TripView and wants to stop. They want their own phone app that covers what
they actually use TripView for, backed by the same live Transport for NSW (TfNSW) data, and
looking professional. Success = they delete TripView and use this daily without missing it.

## Goals

1. **Saved trips** — user saves origin→destination trips (e.g. home→work). Home screen shows
   one card per saved trip with the next few departures: countdown, scheduled vs live time,
   delay (red when late), platform, cancellations.
2. **Live times / trip detail** — tap a departure to see every leg and stop with live times,
   including interchanges.
3. **Track a train** — from a departure, follow that service on a real street map (OSM) with
   the actual route geometry drawn, the vehicle's live position, and the user's own GPS position
   snapped to the line; the map follows the user. Live arrival time at the user's stop,
   auto-refresh (~10–15 s) while the screen is open. (Revised 2026-12-02 after mockups.)
4. **Disruption banners** — no Disruptions tab. When a current alert affects a line or stop of a
   saved trip, a banner shows on that trip's home card and on its journey screens; tap to read.
   (Revised 2026-12-02: replaces the network-wide disruptions map/list.)
4b. **Fare** — second tab. Every journey shows its estimated Opal fare (from the TfNSW trip
   planner, which prices peak/off-peak and same-journey transfers). "Log trip" records a trip the
   user actually took (fare prefilled, editable, time = now, editable). Fare stats apply Opal caps
   (daily, Sunday, weekly Mon–Sun; amounts editable in Settings): this week / this month spend,
   trip count, average per trip, spend per saved trip, progress to this week's cap, log history
   with delete. Rider type default Adult; Settings offers Child/Youth, Concession, Senior.
   (Added 2026-12-02, user decision: apply caps.)
5. **Ask by voice** — mic button: user says "next train home", "Central to Parramatta",
   "trains from Strathfield". App opens the matching saved trip, or plans the trip, or
   shows departures from a stop. Fallback: a text box (iOS keyboard dictation works there).
6. **Professional look** — clean, dark-first, original name and visuals. Not TripView's
   or TfNSW's branding.

## Non-goals (for v1)

- Push notifications / "leave now" alerts (iOS web-push needs extra setup; later).
- Offline timetables (app needs a connection; show last-loaded data with a "stale" badge).
- Reading the user's real Opal card account/balance (fares are estimated and logged manually).
- Network-wide disruptions map.
- Multi-user accounts, sync between devices. Saved trips live on the phone (localStorage).

## Anti-goals

- Anything that costs the user money to run.
- Laggy live tracking (the reason Apps Script was rejected).
- Exposing the user's API key in the public site.
- Imitating TripView or TfNSW branding.

## Constraints

- User's phone is an iPhone; app is installed via Safari "Add to Home Screen" (PWA), same as
  their Weight Log app (memory: iOS standalone height bug — size the frame with the
  `--app-h` approach used there, not 100vh).
- Hosting: GitHub Pages under the user's existing GitHub account (phillipdta-boop), new
  public repo. Self-update via version.json, same as Weight Log.
- Data: TfNSW Open Data Hub, free API key the user creates themselves.
  - Trip Planner API (`https://api.transport.nsw.gov.au/v1/tp/`): `stop_finder`, `trip`,
    `departure_mon` (includes realtime), `add_info` (alerts/disruptions).
  - GTFS-realtime (protobuf): vehicle positions and trip updates for Sydney Trains / Metro
    (and other modes as available) for train tracking on the map.
  - Auth header `Authorization: apikey <key>`. API does not allow direct browser calls (CORS).
- Relay: Cloudflare Worker (free tier, user creates the account; I walk them through deploy).
  Holds the key as a secret; decodes GTFS-R protobuf server-side and returns small JSON.
- Voice: Web Speech API (`webkitSpeechRecognition`) where available; it is unreliable in iOS
  standalone mode, so the text-box fallback is mandatory, not optional.

## Approaches considered

- **A. PWA + Cloudflare Worker relay — CHOSEN.** Fast (<0.5 s typical), free 100k req/day,
  can decode binary vehicle feeds. Cost: new free Cloudflare account.
- B. PWA + Apps Script relay. No new account, but +1–2 s per request (worse cold), awkward
  with protobuf → laggy tracking. Rejected by user.
- C. Native App Store app. Needs a Mac and ~A$149/yr Apple developer fee — contradicts the
  goal of not paying. Ruled out.

## Design

### Pieces

1. **Worker** (`worker/`): small JSON API, CORS allowed only for the Pages origin (+ localhost
   for dev). Routes (names are the builder's call):
   - stop search → `stop_finder`
   - trip plan (origin, destination, time) → `trip`
   - departures from stop → `departure_mon`
   - alerts → `add_info`, normalised to {id, title, text, lines, stops, start, end, severity}
   - vehicles (mode/line filter) → GTFS-R vehicle positions decoded to
     {tripId, route, lat, lon, bearing, timestamp}
   - single trip live status → GTFS-R trip updates for one trip
   Short edge caching (~10–20 s) on realtime routes, longer on stop search.
   Light abuse protection: origin check + a shared app token header (not a real secret, just
   stops casual scraping of the free quota).
2. **PWA** (`pwa/`): plain HTML/CSS/JS (no framework, matching Weight Log), Leaflet +
   OpenStreetMap tiles for maps. Screens:
   - **Home**: saved trip cards with next 3 departures; pull/tap to refresh; auto-refresh
     every 30 s while visible. Mic button + search box in the header.
   - **Trip results**: departures for an origin→destination with legs summary.
   - **Trip detail**: legs, stops, live times, platform; "Track" button.
   - **Track**: real OSM map, route geometry from the planner leg path, vehicle marker, user's
     GPS dot snapped to the line (map follows the user; a "Follow" toggle stops following when
     they pan), ETA at user's stop, refresh 10–15 s, stops when the screen is hidden.
   - **Disruption banner** on home cards / journey screens for alerts matching the trip's lines
     or stops.
   - **Fare** tab: stats (caps applied) + log history; "Log trip" on journey screens and home
     cards with the estimated fare prefilled.
   - Tab bar: Trips · Fare · Settings.
   - **Add/edit trip**: three ways to pick stops (user decision 2026-12-02): stop search
     (autocomplete + "Near me"), **Pick on map** (train + Metro network map: real OSM map with
     line geometries in line colours and station dots; tap a station → "Start here"/"End here";
     buses not shown — my call, too many stops), and **by voice** ("add trip Strathfield to
     Wynyard", optionally with a name) which opens this screen prefilled for confirmation.
     Name the trip ("Home → Work"), reorder/delete.
     Network map data: a one-off build script turns TfNSW GTFS static (Sydney Trains + Metro:
     parent stations + route shapes) into a small bundled GeoJSON (my call); tapped stations
     are resolved to Trip Planner stop ids via stop_finder by name.
   - **Settings**: relay URL (prefilled), about/version.
3. **Voice parser**: client-side, simple rules, no AI service:
   - matches a saved trip name/nickname ("home", "work") → open that trip
   - "X to Y" / "from X to Y" → stop_finder both, plan trip
   - "trains from X" / "departures X" → departures at X
   - otherwise → treat as stop search

### Look

Name "Trippie" (user decision). Logo: sleek, original transport-style mark (stylised track/route line forming a "T", accent colour) used as app icon, header mark and splash; SVG master + PNG icon sizes for iOS. Dark-first, light mode follows system.
One accent colour, line colours for Sydney Trains lines shown as small pills (T1, T2…) since
users rely on them to identify lines. System font stack, large countdown numerals, generous
spacing. Mockups shown to the user before building the UI.

## Modes and saved-trip definition

- **Modes: Sydney Trains, Sydney Metro, and buses** (user decision). Light rail and ferries
  are out of scope for v1 (they still appear incidentally in planner results; no tracking,
  no special styling). Worker fetches GTFS-R vehicle positions / trip updates for trains,
  metro and buses. The bus feed is large: the Worker must filter by route/trip before
  returning, cache the decoded feed briefly (~15 s), and stay within the free-tier CPU limit
  (if it can't, only decode buses on demand for the one route being tracked). "Track" is available on train, metro and bus
  departures. Line pills: T-lines, M1, and bus route numbers.
- **Saved trip = origin stop + destination stop** (my call, TripView-style). The card uses the
  `trip` planner for the next few journeys between them, including ones with changes (shown
  as a "1 change" badge). Each row shows first-leg departure time, live delay, and the
  departure platform/stand.
- **Location**: used on demand only — the "Near me" button in stop search, and the Track
  screen (to show the user's position on the line; revised 2026-12-02). Nothing else uses it.
  Voice tie-break without location: "next train home" / "…to work" opens the saved trip
  whose **destination** matches the word; "from home" matches the origin.

## Decided by the user

- Modes: trains, metro, buses.
- Platform: home-screen web app (PWA), not App Store.
- Relay: Cloudflare Worker.
- Voice: ask by voice (not spoken answers).
- Feature set: saved trips, live times, tracking upcoming trains, professional look.
- After mockups (2026-12-02): disruptions become per-trip banners (no tab); new Fare tab with
  logged trips and Opal caps applied; Track map shows the real line and the user's GPS position
  following along it. No changes requested to the logo or overall look.

## Left to the builder

Exact worker route names, file layout, caching numbers, how to match a planned journey's
realtime trip id to the GTFS-R vehicle feed, and the polling details — within the constraints above.
