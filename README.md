# Leaf Relay

A live multiplayer wind relay. Open the [flight deck](https://leafup-airfield.jfj22342.workers.dev/), lift the shared maple leaf with Space, a tap or an upward swipe, and send the invitation to another pilot before the timer runs out. A different pilot must take the next turn. Every landing produces a shareable PNG specimen and adds a leaf to the community tree. A new pilot counts toward the invitation milestone after their first accepted gust.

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


## Community contribution review

Players can submit public evidence using the [community contribution form](https://github.com/GHOSTXrun/Leaf-Relay/issues/new?template=community-contribution.yml). Review the evidence, check for duplicate submissions, and record the decision on the issue. Submissions can be reviewed before treasury activation. After activation, any approved payout goes through the rewards wallet. Confirm the recipient's public address directly and record the finalized transaction in the corresponding treasury batch.

## Community treasury operation

The treasury page at `/treasury.html` starts pending. Publish the mint, rewards wallet, buyback wallet, beneficiary, fee split in basis points and lock duration in `public/treasury-data.js` after approving the policy. Use public addresses only.

1. Identify the Pump coin's pairing and existing fee configuration. For eligible creator-fee coins, approve the split and destination wallets before changing sharing recipients. Pump's final shareholder update revokes its admin. Leave recurring transactions under wallet control.
2. Claim and distribute the creator fees. Use the rewards wallet to pay approved community rewards. Keep this budget distinct from the buyback allocation.
3. For the buyback allocation, get an executable quote for the exact Leaf Relay mint from Jupiter if it supports the pair. An authorized signer reviews the amount, destination, fees and minimum received before signing. Wait for finalization and check the token amount actually received.
4. Deposit the received tokens into a Streamflow Token Lock. Record the lock account, beneficiary, unlock time and token amount. Confirm that the lock cannot be cancelled or transferred under the approved policy before publishing.
5. Publish each fee cycle as a batch in `public/treasury-data.js`. Required fields are `label` and `feeClaim`. Add `reward`, `buyback`, `lock` (transaction signatures), and `lockAccount` (public address) as those steps finalize. Check the signatures and amounts in Solana Explorer first. Reconcile any unspent funds and fees separately. An omitted record is shown by the absence of its transaction link.

The Worker serves the public ledger and uses no signing keys. Community game participation and browser-pilot counts do not create an on-chain payout entitlement.

- Pump creator fee sharing: https://github.com/pump-fun/pump-public-docs/blob/main/docs/instructions/CREATOR_FEE_SHARING.md
- Jupiter order and execute: https://github.com/jup-ag/docs/blob/main/swap/order-and-execute.mdx
- Streamflow Token Lock: https://github.com/streamflow-finance/js-sdk/blob/master/packages/stream/README.md

## Market flight

The live homepage visualizes market cap as leaf height on a logarithmic scale. Gust count is the current wallet-level holder count from Birdeye. The same feed powers the paginated holder ranking. The provider allows browsing up to 10,000 ranked wallets. The gust count still uses the total wallet count. Birdeye is required for the holder count and ranking. Its plan must allow Token Holder in wallet mode. Short changes in holder count affect the gust animation; only market cap changes the height. The manual multiplayer game lives at `/relay`. Existing flight and invitation links still open the practice flight.

Before launch the dashboard displays a waiting state. In the Cloudflare Worker, set the Solana mint as the Production runtime variable `PUMPFUN_MINT`. Without a key, DEX Screener powers the market cap after it indexes a Solana pair and provides that field. Missing market cap remains pending. To enable holder data, optionally add `BIRDEYE_API_KEY` as a Worker secret with access to Token Holder and Token Overview. The keyed version uses Birdeye for market cap. No key is sent to browsers. Market snapshots refresh at most every five minutes per active Worker instance, and the dashboard labels previously fetched data as stale when a refresh fails.
