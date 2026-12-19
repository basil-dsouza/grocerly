# Grocerly — Agent Instructions

Follow these instructions and guardrails whenever planning, coding, testing, or modifying the Grocerly repository.

---

## 1. Authoritative Documentation

Before making changes, consult the relevant project docs:

* [solution.md](solution.md) — Functional requirements, RBAC tiers, and ubiquitous language.
* [architecture.md](architecture.md) — Stack, GCP free-tier constraints, modular monolith structure, Firestore schema, and offline-sync contract.
* [docs/development-and-testing.md](docs/development-and-testing.md) — Local dev (`@Profile("local")`), Firestore Emulator, testing pyramid, and CI/CD.
* [docs/roadmap.md](docs/roadmap.md) — Phased implementation scope (Phases 0–3).

---

## 2. Stack & Infrastructure Invariants

* **Backend:** Java 25 (LTS), Spring Boot 4.2, Spring Modulith 2.x.
  * Use Spring Modulith strictly for **compile-time/test-time boundary verification** (`ApplicationModules.verify()`). Do **not** enable runtime event outbox persistence.
* **Frontend:** React + TypeScript + Vite + Tailwind CSS + TanStack Query, mobile-first responsive PWA.
  * Compile frontend assets into Spring Boot `static/` and serve them from the single fat JAR.
* **Hosting:** Google App Engine Standard (`runtime: java25`, instance class `F2`, `min_instances: 0`, `max_instances: 1`). Keep startup lean and memory footprint comfortable inside 768 MB RAM.
* **Database:** Google Cloud Firestore (Native Mode), authenticating via App Engine ADC in production and `FIRESTORE_EMULATOR_HOST` locally. Never add DB passwords or relational databases.
* **Auth:** Google OAuth2 + stateless, signed, HTTP-only JWT cookie so sessions survive App Engine scale-to-zero restarts.
* **Cost Hygiene:** Ensure CI/CD notes/configs include a GCP Artifact Registry cleanup policy retaining only the latest 2–3 container images.

---

## 3. Modular Monolith & DDD Rules

* Top-level modules under `com.grocerly`: `identity`, `catalog`, `shoppinglist`, `pantry`, `store`, `shared`, `localdev`.
* Internal module layering: `domain` (pure POJOs/aggregates, zero framework coupling where practical), `application` (use cases), `infrastructure` (Firestore repositories, REST controllers).
* **Never** import another module's `infrastructure` or internal `domain` classes directly.
* Communicate across modules strictly via **public module APIs** or **synchronous in-process Spring application events**.
* Every change must pass `ApplicationModules.of(GrocerlyApplication.class).verify()`.

---

## 4. Strict Local-Only Dev Code

* **Backend:** All dummy auth (`LocalDevAuthFilter`), persona switching (`/api/dev/switch-persona`), seeding (`/api/dev/seed`), and reset (`/api/dev/reset`) code must live in `com.grocerly.localdev` and be annotated with `@Profile("local")`. Never expose `/api/dev/**` or dummy authentication outside `@Profile("local")`.
* **Frontend:** The `/dev` route and persona-switcher toolbar must be gated behind `import.meta.env.DEV` so Vite tree-shakes them completely out of production builds.

---

## 5. Firestore Read & Write Discipline

* Always fetch a shopping list in a **single document read**.
* Store shopping list items as a **Map keyed by `itemId`** (`items.{itemId}`)—never as an array and never as separate subcollection documents per list item.
* Mutate individual items via **atomic map-field paths** (e.g., `items.{itemId}.isPurchased`). Never overwrite the entire `items` map on a checkbox tap or single-item edit.

---

## 6. Domain & Offline-Sync Invariants

* **Catalog Soft-Delete:** Items may only be deleted from the dedicated Catalog UI and must be soft-deleted (`isDeleted = true`) to preserve archived list integrity. Removing an item from a shopping list or pantry only removes that reference.
* **No Duplicate List Items:** Prevent duplicate entries of the same `HouseholdItem` on a single `ShoppingList`.
* **Store Incomplete-Data Rule:** Unmapped categories in `aisleDirectory` must appear under *Unmapped / Other* and must **never** be reported as unavailable unless explicitly marked `isExcluded = true`.
* **RBAC Enforcement:** Enforce `SHOPPER`, `MANAGER`, `ADMIN`, and `SUPER_ADMIN` permissions server-side on every endpoint (not just in the UI).
  * `SHOPPER`: view active lists and check/uncheck purchased only.
  * `MANAGER`: full operational control over catalog, lists, pantry, store attachments; cannot delete household or manage members/roles.
  * `ADMIN`: full household rights including member management and household deletion.
* **Offline Mutation Queue:** Record offline edits as discrete intent operations in IndexedDB (`SET_PURCHASED`, `ADD_LIST_ITEM`, `REMOVE_LIST_ITEM`)—never full-document replacements. Replay idempotently on reconnect, handle missing items gracefully without overwriting concurrent edits, and display a clear non-blocking conflict banner when a stale tick targets a remotely removed item.

---

## 7. Phase Discipline

* **Build One Phase at a Time:** Do not implement Phase 2 or Phase 3 entities, endpoints, or UI screens during Phase 0/1 unless the user explicitly instructs you to build multiple phases upfront.

---

## 8. Definition of Done

A change or phase is only done when:

1. `ApplicationModules.verify()` passes with zero boundary violations.
2. Every new domain behavior has **Cucumber-JVM BDD coverage** at the use-case level (running against the Firestore Emulator).
3. Every core user workflow (including offline/online toggling via `context.setOffline(true/false)`) has **Playwright E2E coverage** on mobile and desktop viewports.
4. No dev-only endpoints (`/api/dev/**`) or `/dev` frontend routes leak into production builds.
5. Frontend and backend compile cleanly into a single deployable fat JAR.
