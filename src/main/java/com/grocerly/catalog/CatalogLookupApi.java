package com.grocerly.catalog;

import java.util.Collection;
import java.util.Map;
import java.util.Optional;

public interface CatalogLookupApi {
    Optional<CatalogItemView> findItem(String householdId, String itemId);

    Map<String, CatalogItemView> findItemsByIds(String householdId, Collection<String> itemIds);

    CatalogItemView createInlineItem(
            String householdId,
            String name,
            String categoryId,
            String categoryName,
            String defaultNotes
    );
}
