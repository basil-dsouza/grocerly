package com.grocerly.catalog.domain;

import java.time.Instant;

public record HouseholdItem(
        String itemId,
        String name,
        String categoryId,
        String categoryName,
        String defaultNotes,
        boolean isDeleted,
        Instant createdAt
) {
}
