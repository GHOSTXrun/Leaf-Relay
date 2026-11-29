# LEAFUP

A multiplayer wind relay. Everyone watching the same server sees one flight. Send a gust with Space, a tap or an upward swipe. Pass the link to someone else before the leaf lands. Landed flights become illustrated specimens with downloadable PNGs.

## Run locally

Use Node.js 22.13 or newer. Node 24 is recommended. Runtime dependencies are built into Node.

    npm start

Open http://localhost:3000. Use two browser profiles to try a relay. Two tabs in one profile share a pilot identity. The server stores flights and pilot names in .leafup/flights.db. Keep this directory on persistent disk across restarts. All clients must connect to the same server. For production Node hosting, use one persistent instance behind HTTPS. PORT selects its listening port.

    npm test
    npm run build

## Deploy from a GitHub checkout to Cloudflare

1. Commit this source to your own repository. The web interface and API are served together by the Worker built in dist/server/index.js.
2. With Wrangler 4 authenticated to your Cloudflare account, create the database with the first command below. Put the returned database ID in wrangler.jsonc, replacing the placeholder.
3. Apply the SQL migrations to that database and deploy the Worker. Wrangler runs the build automatically.

    npx wrangler@4 d1 create leafup-flights
    npx wrangler@4 d1 migrations apply leafup-flights --remote
    npx wrangler@4 deploy

Open the deployed Worker URL on two devices. The source requires a server for the shared world. GitHub Pages alone only serves static files.

## Pump.fun link

After the token launches, set PUMPFUN_MINT to the project's verified Solana mint address in the Worker environment, or in the environment of the local Node process. Field guide will display the corresponding Pump.fun link. No wallet, payment or token purchase is required to play.

## Invitation growth

After an accepted gust, the pilot can share an invitation from the flight deck. An invitation credits the first accepted gust by a browser pilot who has never played before. An expired flight link still shows its specimen and carries the invitation when the guest joins another flight. Reloading, retries, link opens and returning pilots do not add to the total. The community tree displays this count and the next milestone in increments of ten.

Use two separate browser profiles to verify: send a gust, copy the invitation link, open it in a fresh profile and send a gust. The archive endpoint reports `invitedPilots`. This is an anonymous browser-pilot metric. Cookie resets can create new pilots.

## Game rules and storage

- The server assigns an anonymous pilot cookie. Pilot names are optional, non-unique and captured at gust time. Resetting browser storage creates a new identity.
- A gust can raise the leaf once per turn. Another browser identity must intervene before the same pilot can send another gust in that flight.
- Initial lift lasts roughly 23 seconds. Each handoff computes the leaf's current height from the previously accepted gust, then sets its new trajectory and landing deadline. Clients render between server updates.
- The first gust after landing explicitly starts a new flight. A past deadline closes its flight even if no one has the site open. Each numbered link opens its live relay or its finished specimen.
- A compare-and-insert database write prevents stale concurrent actions. A request ID makes retries idempotent. A SQL trigger updates the flight summary inside the same statement. Landing records use the server deadline.
- A specimen uses actual gust heights and arrival times to draw its veins. Long flights use evenly spaced samples and the final gust. Recorded events remain in the database.

## Layout

- public/ contains the interface, wind-field renderer, physics and supplied maple artwork.
- src/api.mjs contains the session, gust, archive and specimen endpoints.
- drizzle/ contains the SQLite and D1 migration.
- scripts/build.mjs bundles the client and API into a deployable Worker, including all artwork.
- scripts/dev.mjs runs that same Worker locally with the built-in SQLite adapter.
- tests/ tests turn-taking, collisions, replay, deadlines, archive pagination and persistence.

## Technical references

- https://github.com/cloudflare/workers-sdk
- https://developers.cloudflare.com/d1/worker-api/prepared-statements/
- https://developers.cloudflare.com/workers/wrangler/configuration/
