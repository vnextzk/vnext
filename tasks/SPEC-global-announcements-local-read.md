# Spec: Global Announcements With Local Read State

## Objective

Make web announcements visible across all web pages, including public pages before login, and store read state per browser in local storage instead of tying it to a user account.

Current behavior:

- `GET /api/announcements/active` requires an authenticated user.
- The web announcement popup is implemented inside `DashboardPage`, so it only appears on the project list/dashboard route.
- Clicking read calls `POST /api/announcements/:id/read`, which writes to `announcement_reads` keyed by `announcement_id + user_id`.

Target behavior:

- Announcements can appear on every web route, public or authenticated.
- Read/closed state is stored locally in the browser per announcement id.
- Closing announcement `ann_x` only hides `ann_x`; later announcements still appear.
- Web no longer calls the backend read endpoint for this display behavior.

## Tech Stack

- API: Cloudflare Workers, Hono, TypeScript, Drizzle/D1
- Web: React 19, Vite, React Router, i18next, localStorage
- Tests: existing API tests run with `tsx`

## Commands

- API tests: `pnpm --filter @vnext/api test`
- API typecheck: `pnpm --filter @vnext/api typecheck`
- Web typecheck: `pnpm --filter @vnext/web typecheck`
- Focused verification: `pnpm --filter @vnext/api test && pnpm --filter @vnext/api typecheck && pnpm --filter @vnext/web typecheck`

## Project Structure

- `apps/api/src/routes/announcements.ts`: public active announcement endpoint and existing read endpoint.
- `apps/api/src/routes/announcements.test.ts`: focused API behavior tests.
- `apps/web/src/components/announcement-popup.tsx`: global announcement popup and local read-state behavior.
- `apps/web/src/App.tsx`: global placement for announcement popup.
- `apps/web/src/pages/DashboardPage.tsx`: remove dashboard-local announcement popup.
- `doc/04_API接口.md` and `doc/06_前端与管理后台.md`: document global/local-read behavior.

## Code Style

Keep local storage handling small and defensive:

```ts
const READ_ANNOUNCEMENTS_KEY = "vnext_read_announcements";

function readAnnouncementIds() {
  try {
    const parsed = JSON.parse(localStorage.getItem(READ_ANNOUNCEMENTS_KEY) ?? "[]");
    return Array.isArray(parsed) ? new Set(parsed.filter((id) => typeof id === "string")) : new Set<string>();
  } catch {
    return new Set<string>();
  }
}
```

Conventions:

- Keep the existing `announcement` field and add an `announcements` candidate list for local filtering.
- Do not delete the existing `announcement_reads` table or read endpoint.
- Use existing announcement UI styling and i18n keys where practical.
- Do not introduce new dependencies.

## Testing Strategy

- Add focused API tests proving `GET /api/announcements/active` no longer requires a user.
- Verify the active endpoint still localizes title/content, returns `announcement: null` when no published announcement exists, and returns a candidate list for browser-side filtering.
- Use web typecheck for component extraction and localStorage handling.
- Manual verification target: on any public or authenticated web route, a not-locally-read announcement can render; after closing, the same announcement id stays hidden in that browser.

## Boundaries

- Always:
  - Show announcements globally across public and authenticated web pages.
  - Store read state by announcement id in browser localStorage.
  - Keep one visible announcement at a time, matching current behavior.
  - Keep existing backend read table and endpoint for compatibility.
- Ask first:
  - Deleting `announcement_reads` or adding migrations.
  - Adding backend anonymous read tracking.
  - Changing admin announcement creation semantics.
  - Adding analytics for announcement views/reads.
- Never:
  - Tie web display read state to user id.
  - Require login for public announcement display.
  - Store personal data in localStorage for this feature.

## Success Criteria

- `GET /api/announcements/active` works for anonymous users and includes an `announcements` candidate list.
- The announcement popup is mounted globally in the web app, not inside `DashboardPage`.
- Public pages such as `/`, `/pricing`, `/help`, and `/login` can show an active announcement.
- Authenticated pages such as `/dashboard` and project pages can show the same global popup.
- Closing an announcement records that announcement id in localStorage and hides only that id.
- Web no longer calls `POST /api/announcements/:id/read` for popup dismissal.
- Focused API tests and API/web typechecks pass.

## Open Questions

- None. Confirmed intent: local browser storage, per announcement id, no user association.
