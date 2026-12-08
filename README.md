# Steam Badge Companion

A free [GitHub Pages dashboard](https://dr4lera.github.io/steam-badge-companion/) with Steam OpenID sign-in. The Worker backend reads cards in the signed-in account's public Steam inventory, compares them with currently listed trading cards in the Steam Community Market, and ranks unfinished sets by estimated USD cost. The dashboard links each missing card to its official Steam listing; purchases are reviewed and completed on Steam.

The dashboard also estimates the cost to take each listed normal badge to level 5 and totals those estimates. It counts duplicate cards already in the inventory and excludes sets whose Market prices are unavailable from the total. The total shows how many listed sets were priced.

## Publish

- Publish `docs/` from the repository's `main` branch with GitHub Pages.
- Publish `backend/` as a public Worker Site and set `FRONTEND_URL` to the exact GitHub Pages URL, including its trailing slash.
- Set a random 32-byte or longer `AUTH_SECRET` as a backend secret.
- In `docs/app-v2.js`, set `API` to the backend's public URL.

The dashboard stores its short-lived login token in `sessionStorage` and its seasonal goals/manual game list in `localStorage`, scoped by Steam ID. Steam verifies identity. The site never sees a Steam password. The backend reads public badge pages, the public Steam Community inventory, and public Market listings. It cannot access a private inventory or the account wallet.

## How card links work

Each missing card has a direct Steam Community Market listing link. The game-level card button opens a filtered Community Market search. No purchase is made by this dashboard.

## Limitations

Steam can change its public badge HTML, inventory, or Market responses, or restrict profile access. Pricing requires a public Steam inventory and available Market listings. Estimates use the lowest currently listed USD prices and can change before checkout; sets with unavailable prices appear below priced sets. The tracker scans games represented by normal trading cards you already own and excludes standard badges at level 5. The Points Shop Seasonal Badge and Summer/Winter Sale Trading Card Badge are tracked separately.
