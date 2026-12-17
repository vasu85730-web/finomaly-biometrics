# Finomaly — Continuous Behavioral Identity & Money Mule Prevention

**Created by Vasu Sharma**

Finomaly is a zero-hardware, zero-PII continuous behavioral biometrics platform designed to detect **money mule handoffs, account takeovers, and unauthorized keyboard operators** after login credentials or OTPs have already succeeded.

---

## Problem Statement

Modern digital banking and enterprise portals rely almost entirely on **point-in-time authentication** (passwords, PINs, OTPs, and device tokens). Once login succeeds, the session blindly assumes the operator remains the legitimate owner—leaving systems blind to:
- **Rented & Collusive Money Mule Accounts:** Genuine holders log in, complete 2FA/OTP, and hand control to fraud syndicates to disperse funds over instant rails (UPI, IMPS, NEFT).
- **Social Engineering & Remote-Access Scams:** Attackers coax victims into sharing OTPs or remote screen control on trusted devices.
- **Post-Transfer Detection Latency:** Traditional fraud systems inspect transactions after illicit outflows leave the account.

---

## 4-Pillar Biometric & Integrity Engine (`app/demo/biometrics2.ts`)

Finomaly captures sub-millisecond `KeyboardEvent` (`keydown`/`keyup`) timing deltas using `performance.now()` strictly locally—typed characters and passwords are never stored.

1. **5D Biomechanical Vector:**
   - **Average Hold Time** (`40–250 ms`, weight `1.5`)
   - **Average Flight Time** (`20–400 ms`, weight `1.2`)
   - **Typing Velocity** (`15–150 WPM`, weight `1.8`)
   - **Hold Time Variance** (`0–120 ms`, weight `0.8`)
   - **Flight Time Variance** (`0–200 ms`, weight `0.7`)
2. **Weighted Hybrid Similarity + Quadratic Euclidean Penalty:** Tolerates proportional speed changes while sharply penalizing foreign motor rhythms.
3. **Top-50 Digraph Transition Matrix:** Evaluates consecutive two-character timing cadence across 50 frequent English digraph pairs (active at `>= 3` overlapping pairs).
4. **Adaptive Mahalanobis & Dynamic Policy Thresholds:** Engages Ledoit-Wolf ridge covariance regularization (`lambda = 0.05`) at `>= 5` verified sessions and classifies activity into **Match (`>= 85%`)**, **Rushed Step-Up (`65%–84%`)**, or **Mule Anomaly (`< 65%`)**, paired with `event.isTrusted` verification, `< 5 ms` paste burst detection, and 64-bit Locality-Sensitive Hashing (LSH) syndicate tokens.

---

## Application Modules

- **`/` (`app/page.tsx`):** Meridian Institutional overview with a live keystroke telemetry playground (`RhythmStrip` + `LiveTranslationPanel`).
- **`/demo` (`app/demo/page.tsx`):** 3-passage baseline enrollment calibration, live passphrase verification, 5D radar chart, per-dimension delta inspection, and simulated mule transaction quarantine on anomaly.
- **`/challenge` (`app/challenge/page.tsx`):** Live Two-Person Handoff Challenge (Person A calibrates -> Person B attempts takeover on the same keyboard and passphrase).
- **`/audit` (`app/audit/page.tsx`):** Session audit log merging `localStorage` and `/api/audit-logs`, featuring baseline-vs-session visual analysis (`SessionAnalysisModal`) and simulated pre-dispatch banking freeze forensics (`MuleTransactionModal`).

---

## Tech Stack

- **Framework:** Next.js 14.2.5 (App Router), React 18, TypeScript 5
- **UI:** Meridian Institutional Design System (`Plus Jakarta Sans`, `IBM Plex Mono`, SVG 5D Radar Charts)
- **Persistence & APIs:** Next.js Route Handlers (`/api/enroll`, `/api/verify`, `/api/audit-logs`, `/api/audit`), Supabase (`@supabase/supabase-js`) with browser `localStorage` fallback

---

## Local Development

```bash
npm install
cp .env.example .env.local
npm run dev
```
