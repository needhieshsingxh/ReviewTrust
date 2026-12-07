# ReviewTrust Design System

Unified visual tokens, component primitives, layout rules, and theme contracts shared across the Next.js App Router website (`app/globals.css`, `tailwind.config.ts`, `components/`) and the Chromium/Brave Manifest V3 extension popup (`extension/popup.css`, `extension/popup.html`, `extension/popup.mjs`).

## Design Principles

- **Linear-inspired workspace shell**: Restrained zinc/slate hierarchy, fixed left sidebar on app routes (`232px`), subtle 1px hairline borders, keyboard-focusable controls, and low-glare dark surfaces.
- **Plausible-inspired analytical clarity**: KPI hierarchy, calm spacing, tabular numeric alignment (`tabular-nums`), explicit sample coverage disclosures, and accessible Recharts bar visualizations (`isAnimationActive={false}` with explicit numeric container height and `initialDimension`).
- **Vercel Geist primitives**: Sharp border radii (`6px`–`12px`), `150ms cubic-bezier(0.16, 1, 0.3, 1)` UI transitions, clean segmented tabs, and monospace code/ID treatment.
- **Raycast-inspired landing & extension popup**: Focused `380px` extension surface pairing exact token parity with dark/light theme synchronization, scannable product-detection cards, proportion split bars, and a bottom command-link strip.

## Colour Tokens

Defined in `app/globals.css` (`:root` for light mode and `[data-theme="dark"]` / `.dark` for dark mode), mapped into Tailwind utilities via `tailwind.config.ts`, and mirrored identically in `extension/popup.css`.

### Surfaces & Text

| Token | Light Mode (`:root`) | Dark Mode (`[data-theme="dark"]`) | Usage |
| --- | --- | --- | --- |
| `--background` | `#F8F9FC` | `#101114` | Viewport canvas |
| `--surface` | `#FFFFFF` | `#18191E` | Cards, navigation shell, inputs |
| `--surface-elevated` / `--elevated` | `#EFF1F5` | `#22242B` | Subtle callouts, tracks, hovered controls |
| `--border` | `#E2E4EA` | `#30323B` | Hairline 1px borders & rules |
| `--border-strong` | `#CFD3DC` | `#3E414C` | Focused borders & scrollbars |
| `--foreground` | `#18181B` | `#F4F4F5` | Primary body text & headings |
| `--muted-foreground` / `--muted` | `#626570` | `#A1A1AA` | Secondary metadata & labels |

### Accent & Accessible Semantic Colours

| Role | Base Accent Token | Light Text Token | Dark Text Token | Light Tint / Border | Dark Tint / Border |
| --- | --- | --- | --- | --- | --- |
| Primary accent | `--accent: #6366F1` / `--primary: #5658EA` | `--primary-text: #4F46E5` | `--primary-text: #818CF8` | `rgba(99, 102, 241, 0.10)` | `rgba(99, 102, 241, 0.14)` |
| Positive / Below cutoff | `--positive: #22C55E` | `--positive-text: #15803D` | `--positive-text: #4ADE80` | `rgba(34, 197, 94, 0.10)` / `0.28` | `rgba(34, 197, 94, 0.14)` / `0.30` |
| Warning / Uncertain | `--warning: #F59E0B` | `--warning-text: #B45309` | `--warning-text: #FBBF24` | `rgba(245, 158, 11, 0.10)` / `0.30` | `rgba(245, 158, 11, 0.14)` / `0.30` |
| Negative / Flagged | `--negative: #EF4444` | `--negative-text: #B91C1C` | `--negative-text: #F87171` | `rgba(239, 68, 68, 0.10)` / `0.28` | `rgba(239, 68, 68, 0.14)` / `0.30` |

> **Accessibility note:** `--primary: #5658EA` provides >= 4.5:1 contrast with white button text (`#FFFFFF`), while `--primary-text`, `--positive-text`, `--warning-text`, and `--negative-text` are tuned per theme for readable inline text and status badges. Legacy `--genuine-*`, `--uncertain-*`, and `--suspicious-*` variables remain aliased to the semantic tokens.

## Typography, Radii & Motion

- **Sans stack (`--font-sans`)**: `"Geist", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` with OpenType features `"cv02", "cv03", "cv04", "cv11"`.
- **Mono stack (`--font-mono`)**: `"Geist Mono", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace`.
- **Numeric discipline**: `.tabular-nums` (`font-variant-numeric: tabular-nums`) applied across trust scores, review percentages, rating counts, timestamps, and model evaluation metrics.
- **Radii**: `--radius-sm: 6px`, `--radius-md: 8px`, `--radius-lg: 10px`, `--radius-xl: 12px`.
- **Transitions & reduced motion**: `--ease-ui: 150ms cubic-bezier(0.16, 1, 0.3, 1)`; global `@media (prefers-reduced-motion: reduce)` rule disables animations and transitions across both web and extension CSS.

## Reusable UI Primitives (`components/` & `lib/cn.ts`)

| Module | Purpose |
| --- | --- |
| `lib/cn.ts` | `clsx` + `tailwind-merge` class composition helper |
| `components/ThemeProvider.tsx` & `components/ThemeToggle.tsx` | Synchronizes `data-theme`, `.dark`, `color-scheme`, and `<meta name="theme-color">` with `localStorage["app_theme"]` |
| `components/AppShell.tsx` & `components/Navbar.tsx` | Linear `232px` sidebar layout on workspace/research routes, horizontal `<nav aria-label="Main navigation">` strip below `lg`, minimal top header on `/`, `/login`, `/register`, `/extension/authorize` |
| `components/ui/Button.tsx` | CVA-free `buttonStyles` helper + `<Button>` (`primary`, `secondary`, `ghost`, `danger`) |
| `components/ui/Card.tsx` | `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent` |
| `components/ui/Badge.tsx` | Semantic status and provenance pills (`neutral`, `accent`, `positive`, `warning`, `negative`) |
| `components/ui/Alert.tsx` | Status banners for errors, comparability caveats, and coverage notices |
| `components/ui/Input.tsx` | Styled `Input`, `Select`, and `Textarea` controls matching border/focus tokens |
| `components/ui/EmptyState.tsx`, `Skeleton.tsx`, `Tooltip.tsx` | Standardized empty states, loading shimmer frames, and tooltips |
| `components/ConfirmDialog.tsx` | Accessible replacement for native confirmation prompts |
| `components/charts/ChartParts.tsx` | Theme-aware Recharts tooltip (`ChartTooltip`) |

## Browser Extension Popup Parity (`extension/`)

- Popup width is fixed at `380px` (`min-height: 240px`) in `extension/popup.css` without changing `extension/manifest.json`, `extension/service-worker.mjs`, or `extension/marketplaces.mjs`.
- Dark/light preference persists via `chrome.storage.local["reviewtrust_popup_theme"]` toggled in `extension/popup.mjs`.
- Core DOM contracts preserved: `#status`, `#url`, `#account`, `#availability`, `#progress`, `#progress-stage`, `#progress-text`, `#result`, `#warning`, `#sign-in`, `#analyze`, `#open-dashboard`, `#open-history`, `#open-website`, `#logout`, `#theme-toggle`.
