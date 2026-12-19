package com.grocerly.shoppinglist.domain;

import java.time.Instant;
import java.util.Map;

public record ShoppingList(
        String listId,
        String householdId,
        String name,
        ShoppingListStatus status,
        String targetStoreId,
        Instant createdAt,
        Instant completedAt,
        Map<String, ShoppingListItem> items
) {
}
