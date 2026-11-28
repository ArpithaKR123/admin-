---
name: Nexvia Transit Safety
colors:
  surface: '#f8f9ff'
  surface-dim: '#cbdbf5'
  surface-bright: '#f8f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#eff4ff'
  surface-container: '#e5eeff'
  surface-container-high: '#dce9ff'
  surface-container-highest: '#d3e4fe'
  on-surface: '#0b1c30'
  on-surface-variant: '#43474f'
  inverse-surface: '#213145'
  inverse-on-surface: '#eaf1ff'
  outline: '#737780'
  outline-variant: '#c3c6d1'
  surface-tint: '#3c5f96'
  primary: '#002550'
  on-primary: '#ffffff'
  primary-container: '#123b70'
  on-primary-container: '#85a7e2'
  inverse-primary: '#a9c7ff'
  secondary: '#0051d5'
  on-secondary: '#ffffff'
  secondary-container: '#316bf3'
  on-secondary-container: '#fefcff'
  tertiary: '#382100'
  on-tertiary: '#ffffff'
  tertiary-container: '#563400'
  on-tertiary-container: '#e79400'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#d6e3ff'
  primary-fixed-dim: '#a9c7ff'
  on-primary-fixed: '#001b3e'
  on-primary-fixed-variant: '#21477c'
  secondary-fixed: '#dbe1ff'
  secondary-fixed-dim: '#b4c5ff'
  on-secondary-fixed: '#00174b'
  on-secondary-fixed-variant: '#003ea8'
  tertiary-fixed: '#ffddb8'
  tertiary-fixed-dim: '#ffb95f'
  on-tertiary-fixed: '#2a1700'
  on-tertiary-fixed-variant: '#653e00'
  background: '#f8f9ff'
  on-background: '#0b1c30'
  surface-variant: '#d3e4fe'
typography:
  headline-lg:
    fontFamily: Inter
    fontSize: 30px
    fontWeight: '700'
    lineHeight: 38px
    letterSpacing: -0.02em
  headline-lg-mobile:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 32px
    letterSpacing: -0.015em
  headline-md:
    fontFamily: Inter
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Inter
    fontSize: 17px
    fontWeight: '600'
    lineHeight: 24px
    letterSpacing: 0em
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
    letterSpacing: 0em
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
    letterSpacing: 0em
  body-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 16px
    letterSpacing: 0.01em
  label-lg:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
    letterSpacing: 0.01em
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.02em
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '700'
    lineHeight: 14px
    letterSpacing: 0.04em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  gutter-mobile: 0.75rem
  margin: 1rem
  margin-mobile: 1rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

The design system establishes a high-trust, vigilant, and calming environment tailored for parents tracking their children's school commutes in real time. The brand personality balances institutional authority with empathetic clarity—every glance must provide instant emotional reassurance or clear, actionable awareness. 

The aesthetic is Modern Tactile Minimalism optimized for handheld Android devices. It pairs crisp foundational geometry with soft, physical depth (smooth elevated white cards against an atmospheric pale slate canvas) and high-visibility status telemetry. Interactions are smooth, legible under direct sunlight, and prioritized for one-handed operation during hectic morning and afternoon routines.

## Colors

The palette is engineered around high functional contrast and immediate situational awareness:

- **Primary (`#123B70`)**: Deep Navy Blue anchors institutional safety, structure, top bars, primary navigation, and crucial identification headers.
- **Secondary (`#2563EB`)**: Royal Blue drives active paths, interactive affordances, live GPS breadcrumb paths, and active toggles.
- **Tertiary / School Accent (`#F59E0B`)**: Safety Amber/Yellow designates official transit vehicles, scheduled checkpoints, and cautionary operational telemetry.
- **Neutral (`#64748B`)**: Slate neutral governs supporting metadata, inactive states, and route dividers without competing with telemetry indicators.

### Functional Semantics & Surfaces
- **Canvas Base**: `#F4F7FC` creates a cool, glare-resistant background that allows white modules to stand out.
- **Surface Elevation**: `#FFFFFF` exclusively for cards, bottom sheets, and floating utility panels.
- **Emergency / Alert**: `#EF4444` for missed stops, SOS triggers, route deviations, and critical battery/connectivity drops.
- **Success / Safe Passage**: `#10B981` confirms scanned RFID boarding, verified drop-offs, and on-time arrival.
- **Attention / Delay**: `#F97316` communicates traffic hold-ups and schedule variances.

## Typography

Typography prioritizes rapid glanceability and scan efficiency. Using Inter across all levels provides uniform metric scaling, large x-height, and open counters suited for mobile viewing while walking or multitasking.

- Use tabular numerical figures (`font-variant-numeric: tabular-nums`) for timestamps, live ETAs, speeds, and bus capacity metrics to prevent visual shifting during live location updates.
- Micro-labels (`label-sm`) require uppercase styling with `0.04em` letter spacing for trip condition badges (e.g., "BOARDED", "LIVE GPS").
- Body typography maintains a strict minimum contrast ratio of 4.5:1 against surfaces to ensure readability across outdoor ambient conditions.

## Layout & Spacing

The layout is built on a responsive mobile-first 4-column system on compact screens (under 600dp) expanding to an 8-column layout on tablets. 

- Outer margins are fixed at `1rem` (16dp) on phone viewports to maximize usable map area and dashboard data density while preventing edge-swipe conflicts on modern Android gesture navigation bars.
- Live tracking views implement an interactive map canvas layer behind a dynamic floating sliding bottom sheet (`margin: 1rem`), allowing fluid interaction between real-time spatial positioning and textual trip manifests.
- Element spacing follows a strict 8dp base grid, using `space-xs` (4dp) and `space-sm` (8dp) for tight metadata pairings (such as bus number and driver contact), and `space-md` (16dp) to `space-lg` (24dp) for card padding and distinct telemetry sections.

## Elevation & Depth

Visual hierarchy uses clean, low-opacity ambient shadows tinted with deep navy rather than harsh blacks, preserving the clean Android Material aesthetic:

- **Level 0 (Flat Canvas)**: `#F4F7FC` background used for non-card viewport regions and inactive map underlays.
- **Level 1 (Card & Module Surface)**: `#FFFFFF` resting surfaces with shadow: `0px 2px 8px rgba(18, 59, 112, 0.04), 0px 1px 2px rgba(18, 59, 112, 0.02)`.
- **Level 2 (Active Trip Cards & Bottom Sheets)**: Raised white panels with shadow: `0px 8px 24px rgba(18, 59, 112, 0.08), 0px 2px 6px rgba(18, 59, 112, 0.04)`.
- **Level 3 (Emergency Floating Modals & Live HUD Pinned Controls)**: High floating elements with shadow: `0px 16px 36px rgba(18, 59, 112, 0.14), 0px 4px 12px rgba(18, 59, 112, 0.06)`.
- **Structural Outlines**: When borders are needed for contrast, use hairline borders (`1px solid rgba(18, 59, 112, 0.08)`).

## Shapes

The interface utilizes a tailored corner radius scale that feels modern, safe, and friendly:

- **Primary Cards & Containers**: Standardized to `1rem` (16dp) for a balanced handheld presentation.
- **Status Badges, Chips & Action Buttons**: Fully rounded pill shapes (`9999px`) to distinguish actionable controls and states from content cards.
- **Input Fields & Modal Sheets**: Utilize a generous `1rem` (16dp) corner radius, with bottom modal sheets rounding only the top corners (`rounded-t-2xl` / 16dp).

## Components

### Status Chips & Badges
- **Trip Status Badges**: Pill-shaped containers (`rounded-full`) utilizing light pastel fills with saturated text and leading status indicator dots.
  - *Live GPS*: `#EFF6FF` background, `#2563EB` text, with a pulsing green or blue 6dp beacon dot.
  - *Delayed*: `#FFF7ED` background, `#F97316` text.
  - *Boarded / Dropped Off*: `#ECFDF5` background, `#10B981` text, with an inline check icon.
  - *Critical Alert / SOS*: `#FEF2F2` background, `#EF4444` text with high-contrast icon.

### Cards
- Surface containers are pure `#FFFFFF` with Level 1 elevation and `16dp` corner radii.
- Content layouts within cards use strict visual grouping: child identity banner at the top, live route timeline in the center, and contact or action controls anchored to the bottom.

### Buttons
- **Primary Buttons**: Filled `#123B70` or `#2563EB`, text `#FFFFFF`, height 48dp (minimum touch target), `rounded-full` or `rounded-xl`, with bold text.
- **Secondary Buttons**: Transparent background, `1.5px` solid outline using primary or neutral tints, height 44dp.
- **Emergency Call / SOS Button**: Compact floating pill with `#EF4444` fill, white typography, and Level 3 ambient red drop shadow.

### Input Fields & Controls
- Form controls (e.g., student search, guardian authorization inputs) use `#FFFFFF` fill with an unobtrusive `1px` border of `#E2E8F0`. On focus, the field elevates to a `2px` border of `#2563EB` with a soft outer ring.
- Checkboxes and toggles use `#2563EB` for active checked states with high-contrast white ticks.

### Route Milestones & Child Switcher
- **Vertical Progress Stepper**: Continuous 2dp vertical connecting line (`#E2E8F0`), with 12dp milestone circles representing stops. The current bus position is signified by a 24dp pulsating target icon.
- **Child Switcher Header**: Horizontal pill selector at the app top bar displaying child avatar, first name, and current state indicator (e.g., "In Transit", "At School").