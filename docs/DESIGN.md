# Sports Keeda design

The local Astro edition builds a homepage, sport desks and original article paths from 122 imported WordPress posts and five pages. The separate Node server and RSS tools remain available. Primary sport inventory is football, cricket and basketball (WNBA). Sport stories also appear in general and culture categories. Traffic by sport is unavailable, so football is the first working assumption for rollout.

Shared components include Layout (navigation, intro, game and footer), Edition (desk listings), AdPreview (mock inventory), and the article template. The homepage contains sport shelves, quiz modules and a filterable story library.

## Work order

1. Inventory the Astro routes, WordPress data and existing components.
2. Establish navy, ocean, teal and gold brand tokens and shared heading treatments. Assets live in public/brand.
3. Build the navigation, streak chip and score ticker. A live ticker needs an authorized score feed with timestamps, match IDs and rights to display crests. The current WordPress import contains articles rather than a live match feed.
4. Implement the first-visit sequence, skip and replay controls, reduced motion, and responsive landing position.
5. Build and validate a sourced question bank before enabling the full session modes.
6. Roll out football, cricket and basketball modules with sport-specific interactions and local preferences.
7. Add team-labelled stats using a validated feed or clearly identified historical fixtures.
8. Add persistent XP, streaks, badges and daily challenges. Settle predictions only against verified match results. Local votes can describe personal picks, not audience voting.
9. Verify accessibility, keyboard controls, breakpoints, browser flows and Lighthouse targets before release.

Use the existing canonical routes and noindex local preview. Live WordPress and real ad delivery are outside this preview.

## Motion

Layout mounts Astro ClientRouter and keeps the masthead, including Quick Play and its streak chip, across client navigations. Main content uses the directional transitions in src/lib/motion.ts. Match hero transition names between homepage sport headings and desk headings. The sport-to-sport ball cue runs for 400 ms. Reduced motion disables directional animation and smooth scrolling.

src/scripts/motion.ts initializes on astro:page-load and cancels listeners, Lenis and GSAP state on astro:before-swap. Use data-reveal for a single element, data-stagger for a group of children, data-parallax="0.3" for a decorative background, data-count for a numeric label and data-accent for a sport section color. Keep above-fold content visible. GSAP and ScrollTrigger load only on routes with motion attributes. The progress indicator uses CSS scroll timelines where supported and a scroll listener otherwise. Existing games and search attach their listeners after Astro page load.

## RSS preview

Run npm run feeds:preview to fetch the configured public RSS feeds into data/feeds-preview.json. Build with SK_FEED_PREVIEW=1 to include the reading list and its local source cards. Each card shows the publisher and links to the original. The normal build omits these preview imports. Importing uses a 14-day freshness window for new items, a source host allowlist and canonical-link deduplication. Daily Hive is filtered to sports-related URL paths.

Full-text syndication requires the partner delivery endpoint and per-source rights covering text, images, author credit and attribution. A public article or game URL is not a feed. Match operational scheduling to the approved publishing environment and rebuild the static site after ingestion.

## Editorial decisions from Dinesh

- Writers produce the existing stories. There is no current daily editorial team.
- RSS automation is approved in principle. Configure the partner delivery source and publication rights before enabling full-text ingestion.
- A future CMS must support writers creating, editing, managing and publishing stories and other content.
- SEO and AEO are release workstreams. Preserve original paths and verify redirects, crawlability, article metadata and structured data. Put concise, sourced answers near relevant article headings.
- Homepage story discovery shows five results at a time with on-page pagination. The separate RSS preview shelf is also capped at five. Verify whether this improves ad visibility with slot-level viewability by device after release.

## Local editorial CMS

Run `npm run cms` and open http://127.0.0.1:4330/. Create the owner account with a password you set. The CMS binds to loopback. It stores password hashes, permissions, audit events, drafts and published versions in the ignored `data/cms.json` file. Back up that file separately. Run a single CMS process per store.

Use **Users and permissions** to issue a named login and select individual controls. The owner can disable accounts or reset passwords. Permission changes revoke that account's sessions. Writer changes are saved as drafts. A publisher can publish a saved draft, or unpublish an existing entry. Trash is recoverable and restored entries stay unpublished until explicitly published. Existing paths stay fixed to preserve links.

Use **Rebuild local preview** with a build-enabled account to render changes in Astro. The CMS is a local editorial service. Media is referenced by URL. Site configuration, templates, ads, quizzes, and external identity providers remain separate from editorial content.

## Search release

Preview builds default to noindex and a restrictive robots.txt. The release build requires `SK_INDEXABLE=1`. Confirm canonical and redirect parity, robots and sitemap behavior, title and structured data, and Search Console coverage on the authorized hostname. The CMS can set a search description and a visible direct answer. AEO relies on clear editorial answers and the same crawlable, trustworthy content used for search.

## CMS access operating procedure

- Stop the local CMS before issuing or reissuing the initial owner login. Run `npm run cms:bootstrap` and open the ignored `data/cms-owner-once.txt` file locally. It expires after one hour. Start `npm run cms` and immediately replace the temporary password after signing in. A temporary login can start one session only. If that session is lost, stop the CMS and reissue the owner credential before onboarding is complete.
- Create named accounts with minimal permissions. Communicate their temporary credentials through the approved private channel. They expire in 24 hours and must be changed before the account can use the CMS. Disable departing accounts promptly. Credential changes revoke existing sessions.
- Configure `SK_SMTP_HOST`, `SK_SMTP_PORT`, `SK_SMTP_USER`, `SK_SMTP_PASSWORD`, and `SK_SMTP_FROM` through the private runtime environment. Use the provider's authorized sender. The recovery address is the central owner mailbox. Verify the requester before privately assisting another account. Never share codes in chat or commit them. Codes expire in ten minutes, are single-use, and are limited to five guesses.
- Keep the CMS bound to loopback. Before hosted use, add an HTTPS deployment configuration, secure cookies, external rate limiting, and a private persistent store with tested backups. For now, authentication and recovery rate limits are local to the process and resets are invalidated on restart.
