# Grocerly — Implementation Roadmap

This roadmap organizes delivery into four sequential phases. By default, build one phase at a time unless explicitly approved to deliver multiple phases upfront.

---

## Phase 0 — Walking Skeleton

**Goal:** End-to-end deployable vertical slice with security, local dev DX, and CI/CD foundations in place.

**Scope & Deliverables:**

* Java 25 / Spring Boot 4.2 / Spring Modulith 2.x project skeleton (`com.grocerly.{identity,catalog,shoppinglist,pantry,store,shared,localdev}`).
* `ApplicationModules.verify()` architecture test.
* Google Cloud Firestore integration + local Firestore Emulator configuration.
* `@Profile("local")` persona switcher (`LocalDevAuthFilter`, `/api/dev/seed`, `/api/dev/reset`, `/api/dev/switch-persona`) and dev-only frontend `/dev` page + toolbar (`import.meta.env.DEV`).
* Google OAuth2 login + stateless HTTP-only JWT cookie authentication.
* Basic household creation and listing.
* React (TypeScript, Vite, Tailwind CSS, TanStack Query) mobile-first PWA shell compiled into Spring Boot `static/`.
* GitHub Actions CI/CD workflow for build, test, and deployment to Google App Engine Standard (`F2`, `min_instances: 0`, `max_instances: 1`).

---

## Phase 1 — Core Cupboard-to-Trolley Loop (MVP)

**Goal:** Deliver the complete daily household workflow with offline supermarket resilience.

**Scope & Deliverables:**

* **Household Catalog:** Explicit Catalog UI and inline creation from shopping lists/pantry; `ItemCategory` management; soft-delete (`isDeleted = true`) restricted to Catalog UI.
* **Shopping Lists:** Default (`{Household} - {YYYY-MM-DD}`) and custom naming; free-text quantities (default `1`); duplicate `HouseholdItem` prevention; tick/untick moving items between active and *Purchased* sections; remove from list without affecting catalog; sort/group by name or classification; multiple active lists per household.
* **Pantry:** Explicit staple add/remove; required-for-purchase flagging; push individual or bulk items to an active shopping list.
* **Completion & Archival:** Transition list from `ACTIVE` to read-only `ARCHIVED`; optional sync of purchased items to pantry (clear replenishment flags and/or add newly bought items as staples).
* **Offline PWA Support:** Service Worker app shell caching, IndexedDB caching for active list/catalog, operation-based mutation queue (`SET_PURCHASED`, `ADD_LIST_ITEM`, `REMOVE_LIST_ITEM`), idempotent reconnect sync, and non-blocking conflict banner.
* **Tests:** Cucumber-JVM BDD coverage for domain rules & sync idempotency; Playwright E2E tests including `context.setOffline(true/false)`.

---

## Phase 2 — Multi-User Sharing & Store Routing

**Goal:** Enable collaborative multi-user shopping and aisle-sorted store layouts.

**Scope & Deliverables:**

* **Household Sharing & RBAC:** Member invitations/management and full enforcement of `SHOPPER`, `MANAGER`, and `ADMIN` permissions across backend endpoints and UI controls.
* **Stores:** Independent `Store` aggregate with `public` / `private` visibility; `aisleDirectory` mapping `ItemCategory` to aisle label, sort order, and explicit `isExcluded` flags.
* **Incomplete-Data Rule:** Unmapped categories display under *Unmapped / Other* and are never reported as unavailable unless explicitly excluded.
* **Store Attachment & Sharing:** Attach public stores or own private stores to a household; attaching a private store shares it with that household's members without making it public.
* **Store-Sorted Shopping Lists:** Group/sort active shopping lists by the attached store's aisle layout.
* **List Cloning:** Create a new active shopping list by cloning a previously archived list.
* **Tests:** Multi-role RBAC BDD & Playwright tests, store routing & incomplete-data tests, offline conflict tests across multiple personas.

---

## Phase 3 — Intelligence & System Operations

**Goal:** Add historical intelligence, classification assistance, and platform administration tools.

**Scope & Deliverables:**

* **Purchase Suggestions:** Analyze archived shopping list frequency to suggest items to add to the pantry or upcoming shopping lists.
* **Classification Assistance:** Retroactive classification workflow with optional suggestions via fuzzy matching or AI.
* **System Admin Maintenance:** Cross-tenant user and household deletion tools with referential consistency guarantees (no orphaned households or dangling memberships).
* **Tests:** BDD and E2E coverage for suggestion logic, classification assistance, and System Admin referential integrity checks.
