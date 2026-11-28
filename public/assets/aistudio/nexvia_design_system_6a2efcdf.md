---
name: "NEXVIA Fleet Command"
description: "High-clarity light-mode transportation operations system pairing a deep navy navigation rail with crisp white data surfaces, transit amber accents, and live GPS telemetry indicators."
---

## Overview

NEXVIA Fleet Command is an authoritative, operations-grade school transportation management system built for district and school administrators. It balances calm, high-legibility white analytical surfaces with a steadfast deep-navy navigation sidebar so dispatchers can monitor live bus locations, verify REAL TRACKER GPS device health, and manage multi-school student rosters without visual fatigue.

The visual language is **Corporate / Modern** with technical precision: crisp 1px structural borders, tabular numerals for coordinates and timestamps, and unambiguous semantic status pills (Online, Offline, Active Trip, Scheduled) that never rely on color alone.

## Colors

The palette anchors on **Deep Fleet Navy** (`#0F2744`) for the persistent admin sidebar and primary actions, paired with a clean **White / Alabaster** (`#FFFFFF` / `#FAF9FC`) main workspace. **Transit Amber** (`#D97706`) highlights school bus markers and urgent dispatch calls to action, while **OSRM Route Blue** (`#0284C7`) traces road geometry on the live map.

- **Navy Sidebar (`navy-sidebar`):** Persistent left navigation rail (`#0F2744`) with crisp slate-white labels (`#F1F5F9`) and active pill highlight (`#1E3A5F`).
- **Primary & Secondary:** Deep navy (`#001229`) for primary buttons and headers; signal blue (`#006398` / `#0284C7`) for route lines and map selection states.
- **Semantic Telemetry:** Forest green (`#15803D`) for `ONLINE` GPS devices and `ACTIVE` trips; crimson (`#BA1A1A`) for `GPS UNAVAILABLE` or `CANCELLED`; muted slate (`#64748B`) for `OFFLINE` devices; amber (`#B45309`) for `SCHEDULED` or expiring-soon alerts.

```yaml
colors:
  navy-sidebar: "#0F2744"
  on-navy-sidebar: "#F1F5F9"
  navy-sidebar-active: "#1E3A5F"
  on-navy-sidebar-active: "#FFFFFF"
  amber-accent: "#B45309"
  on-amber-accent: "#FFFFFF"
  route-blue: "#0284C7"
  on-route-blue: "#131313"
  success: "#15803D"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#14532D"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#78350F"
  offline: "#475569"
  on-offline: "#FFFFFF"
  offline-container: "#F1F5F9"
  on-offline-container: "#334155"
  light:
    primary: "#001229"
    on-primary: "#FFFFFF"
    primary-container: "#0F2744"
    on-primary-container: "#D4E3FF"
    secondary: "#006398"
    on-secondary: "#FFFFFF"
    secondary-container: "#E7F2FF"
    on-secondary-container: "#00476E"
    tertiary: "#210D00"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#FFEDE3"
    on-tertiary-container: "#6E3900"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#F8FAFC"
    on-background: "#1B1C1E"
    surface: "#FFFFFF"
    surface-dim: "#DBD9DC"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F8FAFC"
    surface-container: "#F1F5F9"
    surface-container-high: "#E2E8F0"
    surface-container-highest: "#CBD5E1"
    on-surface: "#1B1C1E"
    surface-variant: "#E0E2EA"
    on-surface-variant: "#44474D"
    outline: "#64748B"
    outline-variant: "#E2E8F0"
    inverse-surface: "#303033"
    inverse-on-surface: "#F2F0F3"
    inverse-primary: "#B2C8ED"
  dark:
    primary: "#B2C8ED"
    on-primary: "#1B314F"
    primary-container: "#0F2744"
    on-primary-container: "#D4E3FF"
    secondary: "#93CCFF"
    on-secondary: "#003351"
    secondary-container: "#004B73"
    on-secondary-container: "#CCE5FF"
    tertiary: "#FFB77D"
    on-tertiary: "#4D2600"
    tertiary-container: "#3F1E00"
    on-tertiary-container: "#FFDCC3"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#121316"
    on-background: "#E3E2E5"
    surface: "#121316"
    surface-dim: "#121316"
    surface-bright: "#38393B"
    surface-container-lowest: "#0D0E10"
    surface-container-low: "#1B1C1E"
    surface-container: "#1F2022"
    surface-container-high: "#292A2C"
    surface-container-highest: "#343537"
    on-surface: "#E3E2E5"
    surface-variant: "#44474D"
    on-surface-variant: "#C4C6CE"
    outline: "#8E9198"
    outline-variant: "#44474D"
    inverse-surface: "#E3E2E5"
    inverse-on-surface: "#303033"
    inverse-primary: "#4A5F7F"
```

## Typography

NEXVIA uses **Red Hat Text** for geometric, high-authority headings and KPI figures, **Radio Canada Big** for clean, scannable body copy and data tables, and **Source Code Pro** for GPS coordinates, Android Device IDs, bus registration plates, and timestamps. All numeric metrics, timestamps, and coordinates use `tabular-nums` so columns align vertically.

```yaml
typography:
  display-lg:
    fontFamily: "Red Hat Text"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Red Hat Text"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Red Hat Text"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Red Hat Text"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.1px
  title-lg:
    fontFamily: "Red Hat Text"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Red Hat Text"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  title-sm:
    fontFamily: "Red Hat Text"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.1px
  body-lg:
    fontFamily: "Radio Canada Big"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Radio Canada Big"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Radio Canada Big"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Radio Canada Big"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Radio Canada Big"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.25px
  label-sm:
    fontFamily: "Radio Canada Big"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

The desktop shell pairs a fixed-width **248px dark navy sidebar** (`min-h-screen`) on the left with a fluid white/slate-tinted main content canvas on the right. On mobile and tablet viewports (`< 1024px`), the sidebar collapses behind a top header drawer toggle and multi-column KPI grids stack cleanly to 2 or 1 columns. A strict **4px / 8px spacing scale** governs all card padding, table cell rhythm, and section gaps.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 32px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy is established through **low-contrast structural outlines** (`1px solid` `light-outline-variant`) on crisp white (`#FFFFFF`) cards resting over a subtle `#F8FAFC` canvas, paired with **recessed tonal table headers** (`#F1F5F9`). Modals, slide-over drawers, and map floating popovers use a subtle ambient shadow (`0 10px 25px -5px rgba(15, 39, 68, 0.12)`) to separate from the map or table beneath.

## Shapes

Cards and data panels use an **8px** radius (`md`), while interactive buttons, inputs, and sidebar navigation items use a **6px** radius (`DEFAULT`). Status badges and GPS connection pills use full pill rounding (`full`).

```yaml
rounded:
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 12px
  xl: 16px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp, functional, and understated. Hover states on sidebar items, table rows, and buttons settle in **120ms** (`ease-out`), while slide-over drawers and modals enter in **200ms** with deceleration. GPS status indicators never pulse decoratively—status changes reflect real telemetry updates only.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Clear, factual, and operational. Labels state exact fleet entities (`Bus Registration`, `Last GPS Update`, `Assigned School`) without marketing filler.
- **Capitalisation:** Sentence case for table descriptions and alerts; Title Case for navigation items, page titles, and button labels.
- **Terminology:** Always use *Bus*, *Route*, *Pickup Stop*, *School*, *Driver*, *Student*, *Parent*, and *GPS Device* consistently. Never show *Driver Login* or *Driver App*.
- **Button and action labels:** Verb + Noun (`Register GPS Device`, `Assign Bus`, `Fit All Buses`, `Start Trip`).
- **GPS & Trip Status:** Explicit uppercase status badges (`ONLINE`, `OFFLINE`, `GPS UNAVAILABLE`, `ACTIVE`, `SCHEDULED`, `COMPLETED`, `CANCELLED`).
- **Numbers & Coordinates:** Coordinates to 5 decimal places (`12.97160, 77.59460`), timestamps in `YYYY-MM-DD HH:MM:SS` or clear relative time (`14s ago`), all with `tabular-nums`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
