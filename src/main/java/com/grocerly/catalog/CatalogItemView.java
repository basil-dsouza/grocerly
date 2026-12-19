package com.grocerly.catalog;

public record CatalogItemView(
        String itemId,
        String name,
        String categoryId,
        String categoryName,
        String defaultNotes,
        boolean deleted
) {
}
