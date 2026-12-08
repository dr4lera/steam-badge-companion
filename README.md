# Steam Badge Companion

A free [GitHub Pages dashboard](https://dr4lera.github.io/steam-badge-companion/) with Steam OpenID sign-in. The Worker backend reads unfinished normal game badges from the signed-in account's Steam badge page, including games with zero cards. It combines those levels with public inventory quantities and current Steam Community Market listings to rank the next craft by estimated USD cost. The dashboard links each missing card to its official Steam listing; purchases are reviewed and completed on Steam.

The dashboard also estimates the cost to take each unfinished normal badge to level 5 and totals those estimates. It counts duplicate cards already in the inventory. If Steam cannot verify every card type and price, the total displays a minimum (≥) using the available Market listings and shows how many sets are fully priced. After the first results appear, the dashboard retries incomplete sets once; each game also has a Refresh price button for a targeted recheck. It projects the account's Steam level from current XP plus 100 XP per remaining craft across tracked badges. Refresh from Steam updates the counts and prices after crafting; the page also refreshes when revisited after three minutes. Steam's public badge page hides uncrafted games with no cards; users can add those by App ID and the dashboard reads the public card-set page to price them.

## Publish

- Publish `docs/` from the repository's `main` branch with GitHub Pages.
- Publish `backend/` as a public Worker Site and set `FRONTEND_URL` to the exact GitHub Pages URL, including its trailing slash.
- Set a random 32-byte or longer `AUTH_SECRET` as a backend secret.
- In `docs/app-v2.js`, set `API` to the backend's public URL.

The dashboard stores its short-lived login token in `sessionStorage` and its seasonal goals/manual game list in `localStorage`, scoped by Steam ID. Steam verifies identity. The site never sees a Steam password. The backend reads public badge pages, the public Steam Community inventory, and public Market listings. It cannot access a private inventory or the account wallet.

## How card links work

Each missing card has a direct Steam Community Market listing link. The game-level card button opens a filtered Community Market search. No purchase is made by this dashboard.

## Limitations

Steam can change its public badge HTML, inventory, or Market responses, or restrict profile access. Pricing requires a public Steam inventory and available Market listings. Estimates use the lowest currently listed USD prices and can change before checkout. When a card count or price cannot be verified, the displayed ≥ amount is a price floor based on available listings, not a full checkout quote. The tracker scans unfinished normal game badges, including those with no cards, and excludes standard badges at level 5. The Points Shop Seasonal Badge and Summer/Winter Sale Trading Card Badge are tracked separately.
