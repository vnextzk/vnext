# Spec: Announcements AI Localization

## Objective
Admin announcement editing should follow the same AI-assisted localization flow used by message templates: editors write the Simplified Chinese source text first, then click one AI action to populate the other supported locales. The admin still reviews and saves manually.

## Tech Stack
- `apps/admin`: React 19, TanStack Query, TanStack Table, Radix UI, sonner
- `apps/api`: Hono, Drizzle, existing AI model selection in `admin.ts`
- Existing locale set: `zh-CN`, `en`, `zh-TW`, `ja`, `ko`

## Commands
- API test: `pnpm --filter @vnext/api test`
- API typecheck: `pnpm --filter @vnext/api typecheck`
- Admin typecheck: `pnpm --filter @vnext/admin typecheck`
- Admin build: `pnpm --filter @vnext/admin build`

## Project Structure
- `apps/api/src/routes/admin.ts` → add announcement localization endpoint and AI helper reuse
- `apps/api/src/routes/admin.test.ts` or route-level test file → verify the new endpoint
- `apps/admin/src/lib/admin-api.ts` → add announcement localization client call
- `apps/admin/src/features/announcements/index.tsx` → add AI localization UI to the announcement editor
- `doc/04_API接口.md` and `doc/06_前端与管理后台.md` → document the new admin flow

## Code Style
- Keep the AI flow parallel to `message-templates` instead of inventing a new pattern.
- Use one mutation hook for the AI action, one toast path for success/failure, and merge localized results back into existing form state.
- Preserve the manual locale tabs; the AI action only fills them.

```tsx
const localizeMutation = useMutation({
  mutationFn: localizeAnnouncement,
  onSuccess: (result) => {
    setForm((previous) => ({
      ...previous,
      title: { ...previous.title, ...result.items.title },
      content: { ...previous.content, ...result.items.content },
    }));
  },
});
```

## Testing Strategy
- Add a focused API test for the new announcement localization endpoint.
- Keep the API and admin typechecks green.
- Verify the admin build still succeeds.
- No browser automation is required unless the UI interaction becomes ambiguous.

## Boundaries
- Always: require `zh-CN` as the source, preserve the existing publish/archive/delete flows, and keep manual edits editable after AI fill.
- Ask first: adding new locales, changing the locale order, or altering announcement publish semantics.
- Never: auto-save announcements immediately after AI generation, change the public web announcement read logic, or add a new database table.

## Success Criteria
- The announcement editor has an AI localization action.
- Clicking the action uses the `zh-CN` announcement text as the source.
- The AI result fills the remaining locale fields and leaves them editable.
- Admins can still save, publish, archive, and delete announcements exactly as before.
- Focused API tests, admin typecheck, and admin build all pass.

## Open Questions
- None. The flow matches the confirmed intent.
