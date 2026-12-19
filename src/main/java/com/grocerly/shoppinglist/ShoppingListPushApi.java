package com.grocerly.shoppinglist;

import java.util.List;

public interface ShoppingListPushApi {

    record PushItemRequest(
            String itemId,
            String name,
            String categoryId,
            String categoryName,
            String quantity,
            String notes
    ) {
    }

    record PushResult(int addedCount, int skippedCount) {
    }

    PushResult pushItemsToList(String householdId, String listId, List<PushItemRequest> items);
}
