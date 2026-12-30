# FinNexa Design System

FinNexa uses a clean, modern, light-first investing interface with full dark-theme support.

---

## 1. Color Palette

| Token | Light Theme (Default) | Dark Theme | Purpose |
| :--- | :--- | :--- | :--- |
| **Page Background** | `#F8FAFC` | `#0B0E14` | Primary canvas background |
| **Card Surface** | `#FFFFFF` | `#111622` | Cards, tables, forms, modals |
| **Border** | `#E5E7EB` | `rgba(148,163,184,0.16)` | Thin structural borders |
| **Primary Text** | `#0F172A` | `#F1F5F9` | Headings, prices, main copy |
| **Secondary Text** | `#475569` | `#94A3B8` | Labels, metadata, captions |
| **Brand Accent** | `#047857` | `#10B981` | Primary buttons, active states, links |
| **Gain Green** | `#047857` | `#10B981` | Positive returns & Buy actions |
| **Loss Red** | `#DC2626` | `#EF4444` | Negative returns & Sell actions |
| **Amber Notice** | `#B45309` | `#F59E0B` | Paper-trading / simulated data notices |

---

## 2. Typography

- **Primary Font (`Inter`)**: All UI headings, body copy, labels, buttons, and navigation.
- **Numeric Alignment (`JetBrains Mono` / `tabular-nums`)**: Rupee values, percentages, quantities, and table figures align cleanly across columns.

---

## 3. Surfaces & Spacing

- Flat, rounded cards (`rounded-2xl` / `14px`) with thin `1px` borders and subtle shadow (`0 1px 2px rgba(15, 23, 42, 0.04)`).
- Generous breathing room between sections (`space-y-6` / `gap-5`).
- Light theme is the default (`data-theme="light"`); dark mode (`data-theme="dark"`) remains available via the header toggle.

---

## 4. Accessibility & Honesty

- Respects `prefers-reduced-motion`.
- Keyboard focus rings use `#047857`.
- Always clearly labels simulated or delayed prices and paper-trading sandbox status.
- Never requires real PAN, Aadhaar, or bank details.
