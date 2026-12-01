# Spec: Community Locale Routing

## Objective

Add locale-aware community entry routing for the web app and admin settings.

Current behavior:

- Admin settings configure one Discord invite URL.
- Web community entry opens that Discord URL.
- The compact web entry only displays one short button, currently "Join Discord" / "加入 Discord".

Target behavior:

- Simplified Chinese (`zh-CN`) users see a QQ group entry.
- All other supported locales see a Discord entry.
- Admins can configure both URLs from the system settings area.
- The web UI remains a single compact call-to-action, not a multi-channel picker.

User-facing copy:

- `zh-CN`: `加入 QQ 群`
- Non-`zh-CN`: keep the existing localized Discord button copy, such as `Join Discord`.

## Tech Stack

- API: Cloudflare Workers, Hono, TypeScript, Zod, KV `CONFIG`
- Web: React 19, Vite, React Router, i18next
- Admin: React 19, Vite, TanStack Router, TanStack Query, axios, Radix/shadcn-style UI
- Shared: TypeScript workspace package `@vnext/shared`

## Commands

- API typecheck: `pnpm --filter @vnext/api typecheck`
- Web typecheck: `pnpm --filter @vnext/web typecheck`
- Admin typecheck: `pnpm --filter @vnext/admin typecheck`
- API tests: `pnpm --filter @vnext/api test`
- Full lint: `pnpm lint`
- Full verify when ready: `pnpm verify`

## Project Structure

- `apps/api/src/routes/status.ts` handles public `/api/community-entry`.
- `apps/api/src/routes/admin.ts` handles admin system settings endpoints.
- `apps/admin/src/features/settings/index.tsx` renders the admin system settings UI.
- `apps/admin/src/lib/admin-api.ts` contains admin settings client calls and types.
- `apps/admin/src/i18n/locales/*.json` contains admin settings copy.
- `apps/web/src/components/community-entry.tsx` renders the web community entry button.
- `apps/web/src/i18n/locales/*.json` contains web community button copy.
- `doc/04_API接口.md` and `doc/06_前端与管理后台.md` should be updated if endpoint shape or settings UI meaning changes.

## Code Style

Prefer neutral community naming in new code so the implementation does not call QQ behavior "Discord".

```ts
type CommunityEntryResponse = {
  qq_group_url: string | null;
  discord_invite_url: string | null;
};

function resolveCommunityEntry(locale: string, data: CommunityEntryResponse) {
  if (locale === "zh-CN") {
    return { url: data.qq_group_url, labelKey: "community.joinQqGroup" };
  }
  return { url: data.discord_invite_url, labelKey: "community.joinDiscord" };
}
```

Conventions:

- Keep API response fields snake_case.
- Keep React component names platform-neutral where they contain shared behavior.
- Preserve existing envelope behavior through `jsonOk`.
- Do not add a database migration; these settings belong in KV/system settings, matching current Discord invite behavior.

## Testing Strategy

- API:
  - Add or update route tests if existing test setup allows simple KV mocks for settings.
  - Verify `/api/community-entry` returns both `qq_group_url` and `discord_invite_url`.
  - Verify admin settings accepts nullable URL values and rejects invalid URL values.
- Web:
  - Typecheck must pass.
  - Verify `zh-CN` resolves the QQ URL and button copy.
  - Verify non-`zh-CN` resolves Discord URL and existing Discord copy.
  - Verify missing selected-channel URL hides the button.
- Admin:
  - Typecheck must pass.
  - Verify both URL inputs load, dirty-state/save behavior works, and previews link to the entered URLs.

## Boundaries

- Always:
  - Keep the web entry as one visible button.
  - Use `zh-CN` locale as the only QQ routing condition.
  - Keep Discord as the default for every other supported locale.
  - Hide the button when the selected channel URL is missing.
  - Preserve backward compatibility for the existing Discord setting key if feasible.
- Ask first:
  - Renaming public endpoint paths.
  - Adding a D1 migration.
  - Adding new dependencies.
  - Adding analytics or click tracking.
  - Showing both QQ and Discord simultaneously.
- Never:
  - Hard-code the production QQ group URL in frontend source.
  - Infer channel from IP, browser region, or account country.
  - Break existing Discord users when QQ is unconfigured.
  - Commit secrets or private invite tokens outside configurable settings.

## Success Criteria

- Admin settings page has configurable fields for:
  - QQ group URL for Simplified Chinese users.
  - Discord invite URL for all other language users.
- Public `/api/community-entry` exposes enough data for the web app to choose the right channel.
- Web homepage and dashboard compact community entry show:
  - `加入 QQ 群` and open the configured QQ URL when current locale is `zh-CN`.
  - Existing localized Discord button copy and open the configured Discord URL otherwise.
- If the selected URL is empty, the community button is not rendered.
- Existing Discord configuration continues to work after the change.
- Relevant typechecks pass.
- Documentation describes the two-channel behavior.

## Open Questions

- None currently. The confirmed rule is: `zh-CN` uses QQ, all other locales use Discord, and both URLs are admin-configurable.
