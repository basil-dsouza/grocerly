package com.grocerly.pantry.domain;

import java.time.Instant;

public record PantryEntry(
        String itemId,
        boolean isRequiredForPurchase,
        String notes,
        Instant updatedAt
) {
}
