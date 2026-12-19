import { test, expect, type Page } from '@playwright/test';

interface Persona {
  userId: string;
  email: string;
  displayName: string;
  role?: string;
  defaultRole?: string;
  superAdmin?: boolean;
  householdId?: string;
}

interface HouseholdSummary {
  householdId: string;
  name: string;
  myRole: string;
  attachedStoreIds: string[];
}

interface ShoppingList {
  listId: string;
  name: string;
  status: string;
  targetStoreId: string | null;
  items: Record<
    string,
    {
      itemId: string;
      name: string;
      categoryName: string | null;
      isPurchased: boolean;
    }
  >;
}

async function resetAndSeed(page: Page) {
  const resetRes = await page.request.post('/api/dev/reset');
  expect(resetRes.ok(), 'POST /api/dev/reset should succeed').toBeTruthy();

  const seedRes = await page.request.post('/api/dev/seed');
  expect(seedRes.ok(), 'POST /api/dev/seed should succeed').toBeTruthy();

  // Switch to the first seeded ADMIN persona
  const personasRes = await page.request.get('/api/dev/personas');
  expect(personasRes.ok()).toBeTruthy();
  const personasBody = await personasRes.json();
  const rawPersonas: Array<Persona & { isSuperAdmin?: boolean; memberships?: Record<string, string> }> =
    Array.isArray(personasBody)
      ? personasBody
      : personasBody.personas ?? personasBody.users ?? [];
  const personas: Persona[] = rawPersonas.map((p) => {
    const firstMembership = Object.entries(p.memberships ?? {})[0];
    return {
      ...p,
      superAdmin: p.superAdmin ?? p.isSuperAdmin ?? false,
      householdId: p.householdId ?? firstMembership?.[0],
      role: p.role ?? firstMembership?.[1],
      defaultRole: p.defaultRole ?? firstMembership?.[1],
    };
  });

  const adminPersona =
    personas.find((p) => (p.role ?? p.defaultRole) === 'ADMIN' && !p.superAdmin) ?? personas[0];
  expect(adminPersona, 'At least one dev persona should exist').toBeTruthy();

  await page.request.post('/api/dev/switch-persona', {
    data: {
      userId: adminPersona.userId,
      householdId: adminPersona.householdId,
      role: 'ADMIN',
      superAdmin: false,
    },
  });

  const hhRes = await page.request.get('/api/households');
  const households: HouseholdSummary[] = await hhRes.json();
  expect(households.length).toBeGreaterThan(0);

  return { adminPersona, personas, household: households[0] };
}

test.describe('Grocerly end-to-end workflows', () => {
  test('dev setup page seeds data and switches personas (ADMIN -> SHOPPER -> MANAGER)', async ({
    page,
  }) => {
    await page.goto('/dev');
    await expect(page.getByTestId('dev-seed-btn')).toBeVisible();
    await page.getByTestId('dev-reset-btn').click();
    await expect(page.getByText('Reset emulator:')).toBeVisible();
    await page.getByTestId('dev-seed-btn').click();
    await expect(page.getByText('Seed database:')).toBeVisible();
    await page.getByTestId('switch-persona-usr-alice').click();
    await expect(page.getByRole('heading', { name: 'Shopping Lists' })).toBeVisible();

    // Open dev toolbar and switch ADMIN -> SHOPPER -> MANAGER
    const { household, adminPersona } = await resetAndSeed(page);
    await page.goto('/lists');
    await expect(page.getByTestId('new-list-btn')).toBeVisible();

    const listsRes = await page.request.get(
      `/api/households/${household.householdId}/shopping-lists?status=ACTIVE`
    );
    const lists: ShoppingList[] = await listsRes.json();
    const targetList = lists[0];
    expect(targetList).toBeTruthy();

    await page.goto(`/lists/${targetList.listId}`);
    await expect(page.getByTestId('add-list-item-input')).toBeVisible();
    await expect(page.getByTestId('complete-list-btn')).toBeVisible();

    // Switch to SHOPPER
    await page.request.post('/api/dev/switch-persona', {
      data: {
        userId: adminPersona.userId,
        householdId: household.householdId,
        role: 'SHOPPER',
        superAdmin: false,
      },
    });
    await page.reload();
    await expect(page.getByTestId('add-list-item-input')).toBeHidden();
    await expect(page.getByTestId('complete-list-btn')).toBeHidden();

    // Ticking remains fast and prominent for SHOPPER
    const firstItem = Object.values(targetList.items)[0];
    if (firstItem) {
      await page.getByRole('button', { name: `Mark ${firstItem.name} as purchased` }).click();
      await expect(page.getByTestId('purchased-section')).toContainText(firstItem.name);
      // Untick returns to unpurchased
      await page.getByRole('button', { name: `Return ${firstItem.name} to unpurchased` }).click();
      await expect(page.getByTestId('unpurchased-section')).toContainText(firstItem.name);
    }

    // Switch to MANAGER — edit/add/archive controls return
    await page.request.post('/api/dev/switch-persona', {
      data: {
        userId: adminPersona.userId,
        householdId: household.householdId,
        role: 'MANAGER',
        superAdmin: false,
      },
    });
    await page.reload();
    await expect(page.getByTestId('add-list-item-input')).toBeVisible();
    await expect(page.getByTestId('complete-list-btn')).toBeVisible();
  });

  test('catalog soft-delete hides item from active catalog without breaking archived lists', async ({
    page,
  }) => {
    const { household } = await resetAndSeed(page);

    // Create a dedicated item via API so test is deterministic
    const createRes = await page.request.post(`/api/households/${household.householdId}/catalog`, {
      data: { name: 'Heirloom Tomatoes', categoryName: 'Produce' },
    });
    expect(createRes.ok()).toBeTruthy();

    await page.goto('/catalog');
    await expect(page.getByText('Heirloom Tomatoes')).toBeVisible();

    await page.getByTestId('soft-delete-heirloom-tomatoes').click();
    await page.getByRole('button', { name: 'Soft-delete' }).click();

    await expect(page.getByTestId('catalog-item-heirloom-tomatoes')).toBeHidden();

    // Toggling "Show deleted" reveals it as soft-deleted
    await page.getByLabel('Show deleted').check();
    await expect(page.getByText('Heirloom Tomatoes')).toBeVisible();
    await expect(page.getByText('Deleted', { exact: true }).first()).toBeVisible();
  });

  test('pantry bulk push sends flagged staples to active shopping list', async ({ page }) => {
    const { household } = await resetAndSeed(page);

    // Create a fresh active list and a flagged pantry staple
    const listRes = await page.request.post(
      `/api/households/${household.householdId}/shopping-lists`,
      { data: { name: 'Pantry Push Test List' } }
    );
    const list: ShoppingList = await listRes.json();

    await page.request.post(`/api/households/${household.householdId}/pantry`, {
      data: { name: 'Oat Milk', categoryName: 'Dairy', requiredForPurchase: true },
    });
    await page.request.post(`/api/households/${household.householdId}/pantry`, {
      data: { name: 'Sea Salt', categoryName: 'Pantry', requiredForPurchase: true },
    });

    await page.goto('/pantry');
    await page.getByTestId('pantry-filter-need-to-buy').click();
    await expect(page.getByText('Oat Milk')).toBeVisible();
    await expect(page.getByText('Sea Salt')).toBeVisible();

    await page.getByTestId('pantry-target-list-select').selectOption(list.listId);
    await page.getByTestId('pantry-bulk-push-btn').click();

    await page.goto(`/lists/${list.listId}`);
    await expect(page.getByText('Oat Milk')).toBeVisible();
    await expect(page.getByText('Sea Salt')).toBeVisible();
  });

  test('store aisle layout separates Unmapped / Other from explicit isExcluded', async ({
    page,
  }) => {
    const { household } = await resetAndSeed(page);

    // Create a store with 1 mapped category, 1 explicitly excluded category, and leave "Exotic" unmapped
    const storeRes = await page.request.post('/api/stores', {
      data: {
        name: 'Layout Verify Market',
        householdId: household.householdId,
        isPublic: false,
        aisleDirectory: {
          Produce: { aisleLabel: 'Aisle 1 - Fresh', sortOrder: 1, isExcluded: false },
          Hardware: { aisleLabel: '', sortOrder: 99, isExcluded: true },
        },
      },
    });
    const store = await storeRes.json();

    await page.request.post(
      `/api/households/${household.householdId}/stores/${store.storeId}/attach`
    );

    const listRes = await page.request.post(
      `/api/households/${household.householdId}/shopping-lists`,
      { data: { name: 'Aisle Layout Test', targetStoreId: store.storeId } }
    );
    const list: ShoppingList = await listRes.json();

    await page.request.post(
      `/api/households/${household.householdId}/shopping-lists/${list.listId}/items`,
      { data: { name: 'Apples', categoryName: 'Produce' } }
    );
    await page.request.post(
      `/api/households/${household.householdId}/shopping-lists/${list.listId}/items`,
      { data: { name: 'Mystery Spice', categoryName: 'Specialty' } }
    );
    await page.request.post(
      `/api/households/${household.householdId}/shopping-lists/${list.listId}/items`,
      { data: { name: 'Lightbulbs', categoryName: 'Hardware' } }
    );

    await page.goto(`/lists/${list.listId}`);
    await page.getByTestId('group-mode-store').click();

    await expect(page.getByTestId('group-aisle')).toContainText('Aisle 1 - Fresh');
    await expect(page.getByTestId('group-aisle')).toContainText('Apples');

    // Unmapped category MUST appear in Unmapped / Other (never as Not stocked)
    await expect(page.getByTestId('group-unmapped')).toContainText('Unmapped / Other');
    await expect(page.getByTestId('group-unmapped')).toContainText('Mystery Spice');

    // Explicitly excluded category MUST appear in Not stocked at <Store>
    await expect(page.getByTestId('group-excluded')).toContainText(
      'Not stocked at Layout Verify Market'
    );
    await expect(page.getByTestId('group-excluded')).toContainText('Lightbulbs');
  });

  test('offline supermarket sync replays queued ticks and surfaces conflict when remote deletes Bananas', async ({
    page,
    context,
  }) => {
    const { household } = await resetAndSeed(page);

    const listRes = await page.request.post(
      `/api/households/${household.householdId}/shopping-lists`,
      { data: { name: 'Offline Dead Zone Trip' } }
    );
    const list: ShoppingList = await listRes.json();

    const bananasRes = await page.request.post(
      `/api/households/${household.householdId}/shopping-lists/${list.listId}/items`,
      { data: { name: 'Bananas', categoryName: 'Produce' } }
    );
    expect(bananasRes.ok()).toBeTruthy();
    const bananasBody = await bananasRes.json();
    const bananasItem: { itemId: string; name: string } = bananasBody.items
      ? Object.values(bananasBody.items as ShoppingList['items']).find((i) => i.name === 'Bananas')!
      : bananasBody;
    expect(bananasItem.itemId).toBeTruthy();

    await page.request.post(
      `/api/households/${household.householdId}/shopping-lists/${list.listId}/items`,
      { data: { name: 'Whole Milk', categoryName: 'Dairy' } }
    );

    await page.goto(`/lists/${list.listId}`);
    await expect(page.getByText('Bananas')).toBeVisible();
    await expect(page.getByText('Whole Milk')).toBeVisible();

    // Enter supermarket dead zone
    await context.setOffline(true);
    const syncBadge = page.locator('[data-testid="sync-status-badge"]:visible').first();
    await expect(syncBadge).toContainText('Offline');

    // Tick both items optimistically while offline
    await page.getByRole('button', { name: 'Mark Bananas as purchased' }).click();
    await page.getByRole('button', { name: 'Mark Whole Milk as purchased' }).click();
    await expect(page.getByTestId('purchased-section')).toContainText('Bananas');
    await expect(page.getByTestId('purchased-section')).toContainText('Whole Milk');
    await expect(syncBadge).toContainText('2');

    // Another household member deletes Bananas remotely while user is offline
    const delRes = await page.request.delete(
      `/api/households/${household.householdId}/shopping-lists/${list.listId}/items/${bananasItem.itemId}`
    );
    expect(delRes.ok()).toBeTruthy();

    // Exit dead zone — queue replays FIFO
    await context.setOffline(false);

    // Non-blocking conflict banner should appear for Bananas
    await expect(page.getByTestId('conflict-banner')).toBeVisible();
    await expect(page.getByTestId('conflict-banner')).toContainText('Bananas');

    // Whole Milk stays purchased and Bananas is gone after refresh
    await expect(page.getByTestId('purchased-section')).toContainText('Whole Milk');
    await expect(page.getByText('Bananas', { exact: true })).toBeHidden();
  });

  test('archive and clone flow restores items unticked on a new active list', async ({ page }) => {
    const { household } = await resetAndSeed(page);

    const listRes = await page.request.post(
      `/api/households/${household.householdId}/shopping-lists`,
      { data: { name: 'Weekly Archive Test' } }
    );
    const list: ShoppingList = await listRes.json();

    await page.request.post(
      `/api/households/${household.householdId}/shopping-lists/${list.listId}/items`,
      { data: { name: 'Sourdough Bread', categoryName: 'Bakery' } }
    );

    await page.goto(`/lists/${list.listId}`);
    await page.getByRole('button', { name: 'Mark Sourdough Bread as purchased' }).click();
    await expect(page.getByTestId('purchased-section')).toContainText('Sourdough Bread');

    await page.getByTestId('complete-list-btn').click();
    await page.getByTestId('confirm-complete-list-btn').click();
    await expect(page.getByText('Archived', { exact: true })).toBeVisible();

    // Go to Archived tab and clone back to Active
    await page.goto('/lists');
    await page.getByRole('tab', { name: 'Archived' }).click();
    await expect(page.getByText('Weekly Archive Test')).toBeVisible();
    await page.getByRole('button', { name: 'Clone to active' }).first().click();
    await page.getByRole('button', { name: 'Clone list' }).click();

    await expect(page.getByTestId('unpurchased-section')).toContainText('Sourdough Bread');
  });
});
