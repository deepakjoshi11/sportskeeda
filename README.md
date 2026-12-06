# Sports Keeda Node.js migration preview

Run `npm ci`, then `node import-wordpress.mjs` to populate the local content store. Run `npm run build` and `npx astro preview` to open the Astro site. The legacy Node preview is available through `npm run preview:legacy`. Imported content, build output, and installed dependencies are ignored by Git.

The public WordPress REST import is repeatable with `node import-wordpress.mjs`. An exported REST-shaped JSON array can be supplied as the first argument. Preserve the original article paths and dates. This snapshot accesses existing featured/inline media URLs. For migration, obtain a complete WordPress database and uploads backup and transfer media to durable storage. Compare the route inventory against sitemap and access logs, including year/category archives, author and tag pages, pagination, redirects, query strings, comments, legal pages, embeds and custom blocks. The preview sanitizes article HTML. Verify all interactive campaign pages separately. Reproduce title metadata, structured data, canonical tags, sitemap and robots behavior before release. Preview indexing is disabled.

RSS publishing is disabled by default. Add reviewed sources to `feeds.config.json` with `name`, `url`, `articleHost`, `approved: true` and `policy: "headline-and-link"`. This mode publishes a headline with attribution and a link only. Confirm publication rights before enabling other content. Schedule `npm run feeds` as a single dedicated job with persistent, backed-up data storage. A failed run reports an error and retains previous entries. Publication uses the verified feed timestamp. Source links determine deduplication. Keep feed configuration restricted to operators and verify approved endpoints before enabling scheduled fetching.

Revenue parity is a release gate. The saved public evidence includes Taboola publisher widgets, Taboola advertiser tracking, a Google tag, observed AdSense traffic and Taboola player auctions. A publisher-owned GPT/Prebid installation was unverified. Compare WordPress settings with a fresh staging capture by template and slot. Record exact provider account, placement/container, script order, lazy-load behavior, CMP states, acquisition pixel event and GA4 event ownership. Verify one expected call per slot/event and compare no-fill, viewability and CLS at 360, 390 and desktop. Preserve approved ads.txt bytes and HTTP behavior. The current Node preview serves a reserved mock placement and blocks live scripts. Keep new Prebid work separate until WordPress ad parity is demonstrated.

Before cutover, verify the original and staging URL maps and tagged pages, compare delivery diagnostics and reporting, freeze a final content delta, and retain a tested rollback to the WordPress origin. Deployment is a separate release after local and account-backed staging verification.


## Editorial CMS and release search settings

Run `npm run cms` and open http://127.0.0.1:4330/ to create the local owner login. Run `node scripts/check-cms.mjs` for the isolated permission smoke test. See [design notes](docs/DESIGN.md) for the workflow and preview/release indexing settings.


## Hostinger staging deployment

Create a new Node.js web app on a temporary HTTPS domain. Use Node 24 and this repository. The build command is `npm run build`. The runtime command is `npm start`. The site is at `/` and the CMS is at `/cms/`.

Set `SK_CMS_ORIGIN` to the exact temporary HTTPS origin with no trailing slash. The reverse proxy must preserve the public Host header. Leave `SK_INDEXABLE` unset for staging. Set `SK_CMS_STORE` to an absolute filename in a writable, persistent server directory that is outside the web root and survives deployments. Run one app instance against that store. The public WordPress snapshot is pulled during the build if a local copy is absent.

From the server shell, in the app directory and with the same `SK_CMS_STORE`, run `npm run cms:bootstrap` while the app is stopped or before its first start. Read `data/cms-owner-once.txt` privately and sign in at `/cms/` before the credential expires. Use staging credentials. The owner must set a permanent password on the first sign-in. Configure `SK_RECOVERY_EMAIL` and the `SK_SMTP_*` settings through the runtime environment to enable recovery email.

After publishing, use **Rebuild local preview** in the CMS to make the updated static pages visible. A failed build leaves the previously served version in place. `npm start` builds from the persistent store on restart. Run `node scripts/check-cms.mjs --staging` after building to smoke-test the CMS and served pages locally.

Staging ad placements render mock units. Live tags require the authorized hostname and verified publisher and consent configuration.

### WordPress migration coverage

The importer refreshes public posts and pages, preserves their paths, attaches public comments and tags, and records media and taxonomy inventories in the ignored `data/wordpress-inventory.json` file. A public URL inventory does not include private content, server configuration, or plugin data. Media records reference original asset URLs. A complete independent migration requires the WordPress database and uploads export, followed by a route, media, and feature parity check.

To load the production publisher tags on an authorized hostname, set `SK_LIVE_AD_HOST` to that exact hostname and rebuild. Unconfigured builds show layout previews. Review provider approval and consent settings before using paid inventory on staging. The implementation includes Taboola publisher placements and the AdSense loader. Advertiser campaign pixels are separate.

The homepage story browser appends three responsive rows at a time. To serve paid ads between story batches, configure an approved responsive AdSense unit ID through `SK_FEED_ADSENSE_SLOT` alongside `SK_LIVE_AD_HOST`. Existing Taboola placements keep their original provider names. For approved feed sources, `imageHost` may name a licensed HTTPS image host. The standard build reads `data/feeds.json` after an approved feed import. Run the importer on your publishing schedule before rebuilding.

### Production cutover

Use the Hostinger Node application with entry point `staging.mjs` and build command `npm run build`. On the production release set `SK_CMS_ORIGIN=https://sportskeeda.co.in`, `SK_LIVE_AD_HOST=sportskeeda.co.in`, and `SK_INDEXABLE=1`. Keep the verified private `SK_CMS_STORE` supplied by the production operator and take a backup before switching the active release. CMS access remains private.

Include the verified public `data/wordpress.json` snapshot in the deployment package. Otherwise the production build may try to call the old WordPress API on its own hostname after that hostname has already been switched. The archive must exclude the CMS store, analytics, credentials, and local build outputs.

Before switching DNS, serve the WordPress uploads under their original paths on the new stack or migrate them to a verified media origin and update all references. Preserve or explicitly redirect indexed WordPress category and tag archives to equivalent destinations. Keep the old origin and a tested rollback available.

Verify on the production hostname after cutover: HTTPS, homepage and article canonicals, indexable response headers, public robots.txt and sitemap, representative legacy URLs, CMS sign-in, live publisher requests and filled creatives. Verify approved seller records and provider configuration with Google and Taboola. The homepage feed AdSense slot is optional and requires its own valid unit ID. Search and answer engine performance can be measured after crawling.