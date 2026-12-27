# CreatorConnect — Key Screen Wireframes & Responsive Specs (Phase 2)

This document defines the layout structure, states, and responsive rules for the **12 key screens** specified in Section 2.8 prior to building feature endpoints in Phases 4–11.

---

## 1. Landing (`/`) — MarketingLayout
- **Desktop:** Sticky header (with light/dark theme toggle) → Light-first editorial Hero with animated collaboration orbit & ambient glow background + Hero Product Window (Team Assembly view) → Scripted "Try it" Bento Studio → Metric Ribbon → Skills Marquee → Fig. 1 Sticky Scroll Story → Fig. 2 Interactive Preferences → Fig. 3 Week Chart Scrubber → Roles Tabs → Sample Stories & Updates → FAQ Accordion → Invitation CTA → Footer with live readiness dot.
- **Mobile (`360px`):** Hamburger drawer nav, stacked CTAs, sticky story unsticks cleanly into sequential timeline cards, marquee wraps when reduced motion is enabled.

## 2. Login / Auth (`/login`, `/register`, `/forgot-password`, `/reset-password`) — AuthLayout
- **Desktop:** 50/50 split screen — dark editorial brand quote panel on left, centered form card (`Input`, `PasswordInput` with show/hide + strength meter, primary lime pill) on right.
- **Mobile:** Brand panel collapses; compact top header + full-width form.
- **States:** Submitting spinner on button, inline field errors, generic error banner (no enumeration), rate-limit countdown alert.

## 3. Onboarding (`/onboarding`)
- **Structure:** Centered stepper (`Basics` → `Skills` → `Interests & Availability` → `Goal` → `Done`) with immediate step persistence and `Skip for now` secondary action.
- **Mobile:** Compact horizontal step indicator + single-column inputs.

## 4. Dashboard (`/dashboard`) — AppLayout
- **Desktop:** Top greeting + profile completeness progress ring + 4 `StatTile`s → Main column (`Continue` strip, `Suggested projects`, `Needs attention`, `Trending`, `Recently posted`) + Right quick-actions & notifications rail.
- **Mobile:** Sidebar collapses to drawer; single-column cards; rail moves below primary feed.
- **States:** Card skeletons on load, per-section `EmptyState` CTAs, `ErrorState` with retry.

## 5. Marketplace (`/projects`) — AppLayout / Public Shell
- **Desktop:** Sticky `FilterBar` + Left collapsible filter sidebar (`Skills`, `Category`, `Stage`, `Experience`, `Remote`, `Hours/wk`, `Posted within`) + Right results header (`total` count, sort dropdown, grid/list toggle) + 2–3 col `ProjectCard` grid + `Pagination`.
- **Mobile:** Filter sidebar moves into a bottom `Drawer` triggered by a `Filters` pill button.

## 6. Project Detail (`/projects/:slug`)
- **Desktop:** Hero header (Cover gradient/image, `StatusPill`, title, owner card, bookmark/share) + Two-column body: Left (`Summary`, sanitized Markdown description, `RoleCard` accordion with Apply buttons, Logistics) + Right sticky summary rail (primary action, `KeyValueList`, team `AvatarStack`, Report menu).
- **Mobile:** Sticky action bar pins to bottom; right rail stacks above roles.

## 7. Create / Edit Project Wizard (`/projects/new`)
- **Desktop:** Left vertical `Stepper` (`Basics`, `Details`, `Roles`, `Logistics`, `Review`) + Autosave status indicator (`"Saved 3s ago"`) + Right form canvas (`MarkdownEditor`, role builder with `SkillTagInput`).
- **Mobile:** Top compact step progress bar + single-column wizard.

## 8. Public Profile (`/u/:username`) & Settings (`/settings/*`)
- **Structure:** Clean header (`Avatar`, name, headline, location, availability badge, `Open to collaborate` pill) + `Tabs` (`About`, `Portfolio`, `Projects`, `Reviews`). Settings uses left sub-nav (`Profile`, `Account`, `Security`, `Notifications`, `Sessions`) + live preview card.

## 9. Applications Manager (`/projects/:id/applications`) — Owner
- **Desktop:** Project header + Role tabs (`Frontend (3)`, `Designer (1)`) with slot `ProgressBar` + Status filter pills + `ApplicationCard` list + Right side `Drawer` showing full applicant profile without leaving the page.
- **Mobile:** Role tabs scroll horizontally; applicant profile drawer opens full-width.

## 10. Workspace Tasks (`/workspace/:projectId/tasks`) — WorkspaceLayout
- **Desktop:** Persistent `WorkspaceLayout` header (`projectTitle`, `StatusPill`, `AvatarStack`, tab bar) + Filter bar + View toggle (`Kanban` / `SortableTable` List) + 4 `KanbanColumn`s (`To do`, `In progress`, `Review`, `Done`) + Right task detail `Drawer` with `CommentThread`.
- **Mobile:** Columns stack cleanly with keyboard/menu move (`KanbanMoveMenu`) and list view option.

## 11. Notifications (`/notifications`) & Bell Popover
- **Structure:** Header bell badge triggers `Popover` with latest 5 `NotificationListItem`s + `"Mark all read"`. Full page supports `All / Unread` tabs + `Pagination`.

## 12. Admin Portal (`/admin/*`) — AdminLayout
- **Desktop:** `AdminLayout` sidebar (`Overview`, `Reports Queue`, `Users`, `Projects`, `Skills`, `Audit Log`) + `StatTile` row + weekly activity summary + `SortableTable` with search & moderation action drawer.
- **Mobile:** `SortableTable` automatically collapses into key-value mobile cards.
