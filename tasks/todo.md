# Tasks: Announcements AI Localization

## Task 1: Add Announcement Localization API

**Description:** Add a dedicated admin endpoint for announcement localization that reuses the existing AI localization pipeline and returns localized announcement title/content pairs.

**Acceptance criteria:**
- [ ] `POST /api/admin/announcements/localize` is available to admin users.
- [ ] The endpoint accepts `zh-CN` source title/content and returns localized `items` for the supported locales.
- [ ] The endpoint reuses the existing AI model selection and validation behavior.

**Verification:**
- [ ] Tests pass: `pnpm --filter @vnext/api test`
- [ ] Typecheck passes: `pnpm --filter @vnext/api typecheck`

**Dependencies:** None

**Files likely touched:**
- `apps/api/src/routes/admin.ts`
- `apps/api/src/routes/admin.test.ts`
- `apps/api/src/lib/*` if the localization helper is extracted

**Estimated scope:** M

## Task 2: Wire the Admin Announcement Editor

**Description:** Add an AI localization action to the announcement editor so zh-CN content can populate the other locale tabs without changing the manual editing flow.

**Acceptance criteria:**
- [ ] The announcement editor shows an AI localization action near the locale editing area.
- [ ] Clicking the action uses the zh-CN title/content as the source and fills the other locale fields.
- [ ] Manual edits remain available after AI generation.

**Verification:**
- [ ] Typecheck passes: `pnpm --filter @vnext/admin typecheck`
- [ ] Build passes: `pnpm --filter @vnext/admin build`

**Dependencies:** Task 1

**Files likely touched:**
- `apps/admin/src/lib/admin-api.ts`
- `apps/admin/src/features/announcements/index.tsx`

**Estimated scope:** M

## Task 3: Update Docs and Verify

**Description:** Document the new announcement localization workflow and run the focused verification commands.

**Acceptance criteria:**
- [ ] API docs mention the announcement localization endpoint.
- [ ] Frontend/admin docs mention the AI-assisted announcement flow.
- [ ] Verification results are recorded.

**Verification:**
- [ ] Tests pass: `pnpm --filter @vnext/api test`
- [ ] Typecheck passes: `pnpm --filter @vnext/api typecheck`
- [ ] Typecheck passes: `pnpm --filter @vnext/admin typecheck`
- [ ] Build passes: `pnpm --filter @vnext/admin build`

**Dependencies:** Tasks 1-2

**Files likely touched:**
- `doc/04_API接口.md`
- `doc/06_前端与管理后台.md`

**Estimated scope:** S

## Checkpoint: Complete

- [ ] Announcement admins can generate `en`, `zh-TW`, `ja`, and `ko` from `zh-CN`.
- [ ] Manual edits still work after AI generation.
- [ ] API tests, admin typechecks, and admin build pass.
- [ ] Diff is scoped to announcement AI localization.
