package com.grocerly.shoppinglist.domain;

import java.time.Instant;

public record ShoppingListItem(
        String itemId,
        String name,
        String categoryId,
        String categoryName,
        String quantity,
        String notes,
        boolean isPurchased,
        Instant purchasedAt,
        Instant updatedAt
) {
}
