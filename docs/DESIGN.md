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
