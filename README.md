# Steam Badge Companion

A free GitHub Pages badge dashboard with Steam OpenID sign-in. A small Worker backend verifies Steam sign-in and reads badges visible on a public Steam profile. The dashboard links card purchases to the official Steam Community Market; purchases are reviewed and completed on Steam.

## Publish

- Publish `docs/` from the repository's `main` branch with GitHub Pages.
- Publish `backend/` as a public Worker Site and set `FRONTEND_URL` to the exact GitHub Pages URL, including its trailing slash.
- Set a random 32-byte or longer `AUTH_SECRET` as a backend secret.
- In `docs/app.js`, set `API` to the backend's public URL.

The dashboard stores its short-lived login token in `sessionStorage` and its seasonal goals/manual game list in `localStorage`, scoped by Steam ID. Steam verifies identity. The site never sees a Steam password. The backend reads only public badge pages and has no access to account inventory or wallet details.

## How card links work

`Buy cards on Steam` opens a Community Market search filtered to the game's trading cards. `Badge details` opens the official badge page, where Steam can show a **Buy Remaining Cards on the Market** control. No purchase is made by this dashboard.

## Limitations

Steam can change its public badge HTML or restrict profile access. In that case, the dashboard keeps working as a link hub and local seasonal planner, while Steam remains the source of truth. The Points Shop Seasonal Badge and Summer/Winter Sale Trading Card Badge are tracked separately. Public badge pages generally do not expose a complete card inventory, so missing-card counts appear only when available.
