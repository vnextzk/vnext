# Implementation Plan: Announcements AI Localization

## Overview

Add the same AI-assisted localization flow used by message templates to admin announcement editing. The editor should use `zh-CN` as the source, let AI fill the remaining locales, and keep manual review before save.

Spec: `tasks/SPEC-announcements-ai-localization.md`

## Architecture Decisions

- Add a dedicated admin endpoint for announcement localization, but reuse the existing AI localization pipeline and model selection logic.
- Keep the current announcement locale tabs and validation rules; the AI action only populates fields.
- Use the same supported locale set as message templates so admin behavior stays consistent.
- Return localized announcement text in a shape that maps directly onto `AdminAnnouncement.title` and `AdminAnnouncement.content`.

## Dependency Graph

```text
AI localization helper
  -> admin announcement localization endpoint
  -> admin API client helper
  -> announcement editor AI action
      -> docs
```

## Task List

### Phase 1: API Contract

- [ ] Task 1: Add an announcement localization endpoint that reuses the AI localization pipeline.
- [ ] Task 2: Add focused API coverage for the new endpoint.

### Checkpoint: API

- [ ] API tests pass.
- [ ] API typecheck passes.

### Phase 2: Admin UI

- [ ] Task 3: Add an admin API client helper for announcement localization.
- [ ] Task 4: Add an AI localization action to the announcement editor and merge generated text into the form.

### Checkpoint: UI

- [ ] Admin typecheck passes.
- [ ] Announcement editor can populate all non-zh-CN locales from the zh-CN source.
- [ ] Manual edits still work after AI generation.

### Phase 3: Docs and Verification

- [ ] Task 5: Update docs and run focused verification.

### Checkpoint: Complete

- [ ] API tests pass.
- [ ] API and admin typechecks pass.
- [ ] Admin build passes.
- [ ] Docs describe the new announcement localization flow.

## Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| The announcement editor gets cluttered | Medium | Keep the AI control compact and colocated with the locale editor. |
| AI output misses a locale or corrupts a field | Medium | Validate the response shape and leave the manual fields editable. |
| The endpoint drifts from the existing AI flow | Low | Reuse the same localization helper and locale list. |

## Open Questions

- None. Source language and workflow are confirmed.
