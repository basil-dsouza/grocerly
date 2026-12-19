# Grocerly — Solution Specification

*Track what’s in the cupboard. Sort what goes in the trolley.*

Grocerly is a mobile-first web application designed for 3–4 household users to manage home pantry stock, run aisle-sorted grocery shops, and share store layouts. It is engineered for **zero monthly hosting cost** on Google Cloud Platform's always-free tier, low operational maintenance, and reliable offline use inside supermarkets with poor mobile reception.

---

## 1. Ubiquitous Language

| Term | Domain Role | Definition |
| --- | --- | --- |
| **UserAccount** | Entity | An authenticated person signed in via Google OAuth2. |
| **System Admin** | Role | A super user with cross-system maintenance privileges. |
| **Household** | Aggregate Root | The central multi-tenant workspace owning all catalog items, pantries, and shopping lists. |
| **HouseholdItem** | Aggregate Root | A canonical item belonging to a household (name, optional notes, optional classifications). |
| **ItemCategory** | Entity / Tag | A classification applied to items (e.g., *Dairy*, *Produce*) used for grouping and store aisle routing. |
| **ShoppingList** | Aggregate Root | A named list of items to purchase, transitioning from `ACTIVE` to `ARCHIVED`. |
| **Pantry** | Aggregate Root | A household's tracked list of regular staples and their replenishment status. |
| **Store** | Aggregate Root | An independent retail location mapping `ItemCategory` tags to physical locations (e.g., aisles) and explicit exclusions. |

---

## 2. Functional Features

### 2.1 Identity, Households & Access Control

* **Authentication:** Google OAuth2 login only.
* **Household Ownership:** Any authenticated user can create one or more households. A user may belong to multiple households with different roles.
* **Role-Based Sharing:** Households can be shared with other users at three permission tiers:
  * **Shopper (`SHOPPER`):** Can view active lists and check/uncheck items as purchased during a shop. Cannot add/remove items, edit the household catalog, or modify the pantry.
  * **Manager (`MANAGER`):** Full operational control over catalog items, shopping lists, pantry, and store attachments. Cannot delete the household or manage members/roles.
  * **Admin (`ADMIN`):** Full rights identical to the household creator, including member management and household deletion.

### 2.2 System Administration

* **Global Maintenance:** System Admins can delete users and households across the platform.
* **Referential Consistency:** Administrative deletions must leave the system in a consistent state (e.g., preventing orphaned households or dangling memberships when deleting a user).

### 2.3 Household Catalog (`HouseholdItem` & `ItemCategory`)

* **Attributes:** Items belong to a household and store a **name**, optional **notes**, and optional **classifications/tags**.
* **Independent Lifecycle:** A catalog item may exist on shopping lists, in the pantry, in both, or in neither.
* **Creation:** Items and classifications can be added explicitly via a dedicated Catalog UI or inline while adding to a shopping list or pantry.
* **Safe Deletion:** Catalog items can only be deleted from the dedicated Catalog UI (soft-deleted via `isDeleted = true` to preserve archived list history). Removing an item from a shopping list or pantry only removes that list reference.
* **Classification Assistance *(Optional / Later Phase)*:** Support adding classifications later, with optional suggestions via fuzzy matching or AI.

### 2.4 Shopping Lists

* **Naming & Reuse:** Lists support custom names and default to a date + household combination (e.g., `Home - 2026-12-19`). New lists can also be created by cloning a previously archived list.
* **Item Entry:** Items can be added directly on the shopping list screen or pushed from the pantry, each with an optional **quantity** (free-text, defaulting to `1`). Multiple active lists per household are permitted; duplicate entries of the same `HouseholdItem` on a single list are prevented.
* **Active Shopping Run:**
  * Ticking an item marks it **purchased** and moves it to a separate *Purchased* section on the same screen.
  * Unticking a purchased item returns it to the unpurchased section.
  * Items can be removed from the list entirely without affecting the household catalog.
* **Sorting & Grouping:** Lists can be sorted or grouped by **classification**, **name**, or an attached **store's layout**.
* **Completion & Archival:** Completing a list marks it `ARCHIVED` (read-only) for historical viewing and future purchase analysis. On completion, the user can opt to sync purchased items to the pantry (clearing replenishment flags and/or adding newly bought items as staples).

### 2.5 Pantry

* **Staple Tracking:** Explicitly add and remove regularly used household items.
* **Replenishment Flagging:** Mark pantry items as **required for purchase** so they can be pushed individually or in bulk onto an active shopping list.
* **Purchase Suggestions *(Later Phase)*:** Suggest items to add to the pantry or upcoming lists based on regular purchase frequency from archived lists.

### 2.6 Stores

* **Aisle Directory:** Maps `ItemCategory` tags to physical locations within a store (e.g., *Dairy → Aisle 4*) with a defined sort order.
* **Explicit Exclusions:** Records specific categories the store is known *not* to stock.
* **Incomplete-Data Rule:** Store data is assumed to be incomplete. Unmapped categories appear under *Unmapped / Other* and must **never** be reported as unavailable unless explicitly flagged as excluded.
* **Visibility & Attachment:**
  * Stores exist independently of households and can be marked **public** or kept **private**.
  * Users can attach any **public** store—or their own **private** store—to a household for use in shopping list views.
  * Attaching a private store to a household automatically shares it with that household's members without making it public.

---

## 3. Documentation Map

* [architecture.md](architecture.md) — Technical stack, GCP always-free infrastructure, modular monolith & DDD structure, Firestore data model, and offline-first conflict resolution contract.
* [docs/development-and-testing.md](docs/development-and-testing.md) — `@Profile("local")` dev tooling, seeding, automated testing pyramid (Modulith, Cucumber-JVM, Playwright), and CI/CD cost hygiene.
* [docs/roadmap.md](docs/roadmap.md) — Phased implementation plan (Phases 0–3) with deliverables and exit criteria.
* [docs/human-actions.md](docs/human-actions.md) — External/manual setup checklist (GitHub repo & secrets, GCP project, Firestore, Artifact Registry cleanup, Google OAuth2, Workload Identity Federation).
* [agent.md](agent.md) — Agent instructions, architectural guardrails, and Definition of Done.
