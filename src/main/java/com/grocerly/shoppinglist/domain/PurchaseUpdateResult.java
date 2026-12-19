package com.grocerly.shoppinglist.domain;

public record PurchaseUpdateResult(
        boolean applied,
        ShoppingListItem item,
        SyncConflictNotice conflict
) {
}
