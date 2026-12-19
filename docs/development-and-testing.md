# Grocerly — Development, Testing & CI/CD Guide

This document describes the local development workflow, seeding/persona-switching tooling, automated testing pyramid, and CI/CD hygiene for Grocerly.

---

## 1. Frictionless Local Development (`@Profile("local")`)

Local development runs without Google OAuth credentials or a live GCP project by combining the local Firestore Emulator with strictly isolated development tooling.

### 1.1 Backend Isolation (`com.grocerly.localdev`)

* All dummy authentication (`LocalDevAuthFilter`) and seeding/reset endpoints live under `com.grocerly.localdev`.
* Every bean and controller in `com.grocerly.localdev` **must** be annotated with `@Profile("local")` so they are never loaded in production.
* Local dev endpoints:
  * `/api/dev/seed` — Seeds a realistic sample household (catalog items, categories, pantry staples, an active shopping list, archived list history, and sample stores).
  * `/api/dev/reset` — Wipes the local Firestore emulator in one click.
  * `/api/dev/switch-persona` — Switches the active user and role on the fly without OAuth login.

### 1.2 Frontend Isolation (`import.meta.env.DEV`)

* The `/dev` setup page and compact persona-switcher toolbar are gated behind `import.meta.env.DEV`.
* Vite tree-shakes and strips these routes/components completely out of production builds.

### 1.3 Capabilities

* No Google OAuth required locally.
* Switch **both the active user and their role** (`ADMIN`, `MANAGER`, `SHOPPER`, `SUPER_ADMIN`) on the fly.
* Seed a realistic sample household with one click.
* Reset/wipe the local Firestore emulator with one click.

### 1.4 Local Firestore Emulator

Run the Firestore Emulator locally via Google Cloud SDK:

```bash
gcloud emulators firestore start
```

Configure the backend to target the emulator using `FIRESTORE_EMULATOR_HOST` when running under the `local` Spring profile.

---

## 2. Automated Testing Pyramid

### 2.1 Architecture Tests (Spring Modulith)

* `ApplicationModules.of(GrocerlyApplication.class).verify()` validates module boundaries at build/test time.
* Ensures zero illegal cross-module dependencies (no importing another module's `infrastructure` or internal `domain` classes).

### 2.2 Domain & Use-Case BDD Tests (Cucumber-JVM + JUnit 5)

* Feature files validate:
  * Business rules (catalog soft-delete, duplicate list item prevention, archival sync, store incomplete-data rule)
  * RBAC enforcement across `SHOPPER`, `MANAGER`, `ADMIN`, and `SUPER_ADMIN`
  * Offline-sync idempotency and conflict notice generation
* Executes against the local **Firestore Emulator** (via `gcloud emulators firestore start` locally, and Testcontainers/emulator in CI).

### 2.3 End-to-End UI Tests (Playwright)

* Covers both **mobile** and **desktop** viewports.
* Uses the `@Profile("local")` persona switcher to test multi-role workflows without external OAuth.
* Uses Playwright's built-in network offline/online toggling (`context.setOffline(true)` / `context.setOffline(false)`) to verify:
  * Instant offline ticks and cached active list rendering
  * Operation queue replay on reconnect
  * Non-blocking conflict banners when stale ticks hit remotely removed items

---

## 3. CI/CD & Cost Hygiene

### 3.1 GitHub Actions Pipeline

Each CI/CD run performs:

1. Build the React frontend (TypeScript check, Vite production build, bundle copied into Spring Boot `static/`).
2. Run backend tests, including Spring Modulith `ApplicationModules.verify()` and Cucumber-JVM BDD tests against the Firestore Emulator.
3. Run Playwright E2E tests (including offline toggle scenarios).
4. Package the single deployable Spring Boot fat JAR.
5. Deploy to Google App Engine Standard (`F2`, `min_instances: 0`, `max_instances: 1`).

### 3.2 GCP Artifact Registry Cleanup Policy

* Configure a **GCP Artifact Registry cleanup policy** to retain only the latest **2–3 container images**.
* Prevents stale deployment artifacts from exceeding free-tier storage limits and incurring unexpected monthly charges.
