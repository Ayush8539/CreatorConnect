# CreatorConnect — Design System & Motion Specification (Phase 2)

**UI Direction:** Runwell-style editorial minimalism (section 2.0): generous spacing, 1px hairline borders, one lime accent (`#C8F04D`), deep green accent text on light surfaces (`#3F5F0A`), a real product window in the hero, and purposeful motion.

---

## 1. Color Tokens (Light & Dark)

All text pairs maintain **≥ 4.5:1 WCAG AA contrast**. Subtree classes `.theme-light` and `.theme-dark` scope identical CSS variables for both global theming and the Hero light/dark compare slider.

| Role | CSS Variable | Light | Dark |
|---|---|---|---|
| Background | `--cc-bg` | `#FAFAF7` (warm off-white) | `#0B0C09` (green-tinted near-black) |
| Surface | `--cc-surface` | `#FFFFFF` | `#12130F` |
| Surface Raised | `--cc-surface-raised` | `#FFFFFF` | `#191B14` |
| Selected / Hover Tint | `--cc-surface-muted` | `#EEEFE7` | `#1B1C16` |
| Hairline Border | `--cc-border` | `#DEDFD6` | `#2A2B24` |
| Text Primary | `--cc-text-primary` | `#11130E` | `#F5F6F0` |
| Text Secondary | `--cc-text-secondary` | `#43463D` | `#C4C7BA` |
| Text Muted | `--cc-text-muted` | `#616457` | `#939789` |
| Accent (Primary Action) | `--cc-accent` | `#C8F04D` (`#0B0C09` text) | `#C8F04D` (`#0B0C09` text) |
| Accent Text (Links / Highlight) | `--cc-accent-text` | `#3F5F0A` | `#C8F04D` |

Semantic statuses (`success`, `warning`, `danger`, `info`, `violet`) use muted surface tints paired with high-contrast foreground text and never replace color alone as the sole signal.

---

## 2. Typography, Spacing & Shape

- **Fonts:** `Geist Sans` (UI & display) + `Geist Mono` (timestamps, IDs, tabular counters, skill-match lines).
- **Scale:**
  - Hero Headline: `clamp(2.875rem, 7.2vw, 6.5rem)` (`46px`–`104px`), weight `700`, tracking `-0.04em`, line-height `1.0`.
  - Section Title: `clamp(2.125rem, 4.2vw, 3.5rem)` (`34px`–`56px`), weight `700`, tracking `-0.04em`.
  - Body: `16px`–`18px`, max reading measure ~70ch.
- **Shape:** Pill buttons (`44px`–`48px` height), `12px` inputs, `20px` cards, `22px` product window with `8px` outer halo (`--cc-halo`), `32px` large callout panels.
- **Dot-matrix texture:** `9px × 9px` dot grid masked from top-left and top-right corners (`opacity <= 0.15`), never placed behind body copy.

---

## 3. Motion System & Hard Rules

- **Allowed properties only:** `transform`, `opacity`, and `clip-path` (60fps composited). Layout properties (`width`, `height`, `top`, `left`) are never animated.
- **Hero entrance:** One orchestrated ~1.2s reveal (announcement badge → headline lines → subtext + CTAs → hero product window slide-up).
- **Scroll & viewport triggers:** Heavy showpieces are lazy-loaded via `React.lazy`, animate only once scrolled into view, and expose keyboard controls + static reduced-motion fallbacks.
- **Reduced motion:** `@media (prefers-reduced-motion: reduce)` and `MotionConfig reducedMotion="user"` collapse transitions and replace the marquee with a static wrapped grid.

---

## 4. Responsive Breakpoints & Content Guidelines

- **Breakpoints:** Mobile `< 640px`, Tablet `640px–1024px`, Desktop `1024px–1440px`, Wide `> 1440px`.
- **Mobile rules:** Zero horizontal scroll; touch targets `>= 44px` for primary/nav controls; tables collapse to stacked cards; filter bars move into bottom drawers.
- **Honest labeling:** Every landing showpiece using sample data or scripted matching is explicitly labelled (*"Scripted demo. No AI..."* / *"Sample data"*); footer status dot reads live `/api/v1/health/ready`.
