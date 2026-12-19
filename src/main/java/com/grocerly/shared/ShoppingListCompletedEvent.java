package com.grocerly.shared;

import java.util.List;

/**
 * Synchronous in-process domain event published when a shopping list is completed and archived.
 */
public record ShoppingListCompletedEvent(
        String householdId,
        String listId,
        List<String> purchasedItemIds,
        boolean clearReplenishmentFlags,
        boolean addPurchasedAsStaples
) {
}
