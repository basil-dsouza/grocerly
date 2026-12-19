# Grocerly — Technical Architecture

This document defines the technical stack, infrastructure constraints, modular monolith structure, Firestore data model, and offline-first synchronization contract for Grocerly. For functional requirements and ubiquitous language, see [solution.md](solution.md).

---

## 1. Architecture Goals & Free-Tier Constraints

* **Zero Monthly Hosting Cost:** Designed to run entirely within Google Cloud Platform's always-free tier for 3–4 household users.
* **Mobile-First PWA:** Responsive web application targeting one-handed supermarket use while scaling cleanly to desktop viewports.
* **Offline-First Supermarket Resilience:** Dead zones inside supermarkets are treated as a first-class design requirement, not an edge case.
* **Low Operational Maintenance:** Single deployable fat JAR serving both REST APIs and compiled React static assets—no separate frontend hosting, no database servers or credentials to rotate, and no distributed microservices.

---

## 2. Technical Stack & Infrastructure

| Layer | Selection | Notes & Constraints |
| --- | --- | --- |
| **Language** | **Java 25 (LTS)** | Supported on Google App Engine Standard (`runtime: java25`). |
| **Backend Framework** | **Spring Boot 4.2** + **Spring Modulith 2.x** | Single deployable service. Spring Modulith is used strictly for **compile-time/test-time boundary verification** (`ApplicationModules.verify()`), not runtime event outbox persistence. |
| **Compute Hosting** | **Google App Engine Standard (`F2`)** | `F2` (768 MB RAM / 1.2 GHz) consumes the 28 free daily `F1` hours at a 2x rate (**14 free wall-clock hours/day**), providing comfortable JVM headroom at \$0/month. `min_instances: 0`, `max_instances: 1`. |
| **Storage** | **Google Cloud Firestore (Native Mode)** | Always-free default database: **1 GiB storage, 50k reads/day, 20k writes/day**. Authenticates via App Engine ADC (no DB passwords). Supports manual ad-hoc inspection/querying via GCP Console. |
| **Frontend** | **React (TypeScript, Vite, Tailwind CSS, TanStack Query)** | Mobile-first responsive PWA targeting one-handed supermarket use while scaling cleanly to desktop. Compiled into Spring Boot `static/` and served from the single JAR. |
| **Authentication** | **Google OAuth2 + Stateless JWT Cookie** | Issues a signed, HTTP-only JWT cookie upon OAuth2 login so sessions survive App Engine scale-to-zero restarts. |
| **CI/CD & Cost Hygiene** | **GitHub Actions** | Builds frontend, runs backend/BDD tests, packages fat JAR, deploys to App Engine. Configure a **GCP Artifact Registry cleanup policy** to retain only the latest 2–3 container images so free storage limits are never exceeded. |

---

## 3. Modular Monolith & DDD Structure

Each bounded context is isolated as a top-level Spring Modulith module and internally layered into:

* **`domain`** — Pure POJOs/aggregates and domain rules (zero framework coupling where practical).
* **`application`** — Use cases, orchestration, and transaction/boundary coordination.
* **`infrastructure`** — Firestore repositories, REST controllers, and external adapters.

```text
com.grocerly/
├── identity/        # UserAccounts, Google OAuth2 / JWT, Households, RBAC memberships
├── catalog/         # HouseholdItems, ItemCategories, soft-delete rules
├── shoppinglist/    # ShoppingLists, item state transitions, archival lifecycle
├── pantry/          # Pantry staples, required-for-purchase flags, restock sync
├── store/           # Stores, aisle directories, explicit exclusions, visibility/sharing
├── shared/          # Common value objects, tenant context, domain event definitions
└── localdev/        # @Profile("local") ONLY — dummy auth filter, persona switcher API, data seeder
```

### Module Communication & Enforcement

* Cross-module communication occurs strictly through **public module APIs** or **synchronous in-process Spring application events**.
* Never import another module's `infrastructure` or internal `domain` classes directly.
* Module boundaries are enforced in CI via:

  ```java
  ApplicationModules.of(GrocerlyApplication.class).verify();
  ```

---

## 4. Cloud Firestore Data Model

To keep daily reads well within the always-free tier and enable safe concurrent offline updates, shopping list items are stored as a **Map keyed by `itemId`** (not an array and not individual subcollection documents). This allows Firestore to:

1. Fetch an entire shopping list in a **single document read**.
2. Execute **atomic field-level updates** (e.g., `items.{itemId}.isPurchased`) without overwriting sibling items.

```text
/users/{userId}
  ├── googleSub, email, displayName, isSuperAdmin
  └── memberships: { "{householdId}": "ADMIN" | "MANAGER" | "SHOPPER" }

/households/{householdId}
  ├── name, createdBy, createdAt
  ├── members: { "{userId}": { email, displayName, role } }
  ├── attachedStoreIds: [ "store-1", ... ]
  │
  ├── /catalog/{itemId}
  │     └── name, categoryId, categoryName, defaultNotes, isDeleted, createdAt
  │
  ├── /categories/{categoryId}
  │     └── name
  │
  ├── /shoppingLists/{listId}
  │     ├── name, status ("ACTIVE" | "ARCHIVED"), targetStoreId, createdAt, completedAt
  │     └── items: {
  │           "{itemId}": {
  │             name, categoryId, categoryName, quantity, notes,
  │             isPurchased, purchasedAt, updatedAt
  │           }
  │         }
  │
  └── /pantry/{itemId}
        └── isRequiredForPurchase, notes, updatedAt

/stores/{storeId}
  ├── name, ownerUserId, householdId (nullable), isPublic
  └── aisleDirectory: {
        "{categoryName}": { aisleLabel, sortOrder, isExcluded }
      }
```

### Key Data Integrity Notes

* **Catalog Soft-Delete:** Deleting a `HouseholdItem` sets `isDeleted = true` rather than removing the document, preserving historical references on archived shopping lists.
* **Duplicate Prevention:** Because `shoppingLists/{listId}.items` is keyed by `itemId`, duplicate entries of the same `HouseholdItem` on a single list are structurally prevented.
* **Store Incomplete-Data Rule:** A missing key in `aisleDirectory` means the store layout is incomplete for that category (*Unmapped / Other*), **not** that the category is unavailable. Only `isExcluded = true` marks a category as explicitly not stocked.

---

## 5. Offline-First & Conflict Resolution Contract

Supermarket dead zones are a first-class design requirement.

### 5.1 Local Caching (PWA + IndexedDB)

* A **Service Worker** caches the application shell (HTML, JS, CSS, icons) so the app loads instantaneously offline.
* **IndexedDB** caches the active shopping list, household catalog, and attached store layouts so browsing, grouping, and ticking work with zero connectivity.

### 5.2 Operation-Based Mutation Queue

Offline actions are recorded as discrete, ordered intent operations in IndexedDB—**never** full-document replacements:

* `SET_PURCHASED(listId, itemId, boolean)`
* `ADD_LIST_ITEM(listId, itemId, quantity, notes)`
* `REMOVE_LIST_ITEM(listId, itemId)`

### 5.3 Idempotent Sync on Reconnect

When network connectivity returns:

1. The client replays queued operations in order against idempotent item-level REST endpoints.
2. Backend handlers apply atomic Firestore map-field updates (e.g., `items.{itemId}.isPurchased`) without overwriting the entire `items` map.
3. After replay finishes, the client refreshes the latest server state for the active list.

### 5.4 Conflict Resolution Rules

| Scenario | Resolution Behavior |
| --- | --- |
| **Two users tick the same item** | Idempotent — resolves silently with no conflict. |
| **User A ticks items offline while User B adds a new item** | Clean merge — User A's ticks apply to their specific map keys; User B's new item appears **unticked** after sync. |
| **User A ticks an item offline that User B deleted from the list** | The server detects the missing map entry, skips the stale update, and returns a structured conflict notice. The UI displays a clear, non-blocking banner (e.g., *"Synced: 'Bananas' was removed by another member while you were offline"*). |
