export type HouseholdRole = 'ADMIN' | 'MANAGER' | 'SHOPPER';

export type ShoppingListStatus = 'ACTIVE' | 'ARCHIVED';

export interface AuthUser {
  userId: string;
  email: string;
  displayName: string;
  superAdmin: boolean;
}

export interface HouseholdSummary {
  householdId: string;
  name: string;
  myRole: HouseholdRole | null;
  memberCount: number;
  attachedStoreIds: string[];
}

export interface HouseholdMember {
  userId: string;
  email: string;
  displayName: string;
  role: HouseholdRole;
}

export interface HouseholdDetail {
  householdId: string;
  name: string;
  members: Record<string, HouseholdMember>;
  attachedStoreIds: string[];
}

export interface ItemCategory {
  categoryId: string;
  name: string;
}

export interface CatalogItem {
  itemId: string;
  name: string;
  categoryId: string | null;
  categoryName: string | null;
  defaultNotes: string | null;
  isDeleted: boolean;
  createdAt?: string | null;
}

export interface AisleEntry {
  aisleLabel: string;
  sortOrder: number;
  isExcluded: boolean;
}

export interface Store {
  storeId: string;
  name: string;
  ownerUserId: string;
  householdId: string | null;
  isPublic: boolean;
  aisleDirectory: Record<string, AisleEntry>;
}

export interface ShoppingListItem {
  itemId: string;
  name: string;
  categoryId: string | null;
  categoryName: string | null;
  quantity: string | null;
  notes: string | null;
  isPurchased: boolean;
  purchasedAt: string | null;
  updatedAt: string | null;
}

export interface ShoppingList {
  listId: string;
  householdId?: string;
  name: string;
  status: ShoppingListStatus;
  targetStoreId: string | null;
  createdAt: string | null;
  completedAt: string | null;
  items: Record<string, ShoppingListItem>;
}

export interface SyncConflict {
  code: string;
  itemId: string;
  itemName?: string | null;
  message: string;
}

export interface SetPurchasedResponse {
  applied: boolean;
  conflict?: SyncConflict | null;
}

export interface PantryItem {
  itemId: string;
  name: string;
  categoryId: string | null;
  categoryName: string | null;
  requiredForPurchase: boolean;
  notes: string | null;
  updatedAt: string | null;
}

export interface ApiErrorBody {
  code?: string;
  message?: string;
}
