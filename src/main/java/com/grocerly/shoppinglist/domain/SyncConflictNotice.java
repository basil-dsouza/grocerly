package com.grocerly.shoppinglist.domain;

public record SyncConflictNotice(
        String code,
        String itemId,
        String itemName,
        String message
) {
}
