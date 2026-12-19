package com.grocerly.shoppinglist.application;

import com.grocerly.shoppinglist.ShoppingListPushApi.PushResult;
import com.grocerly.shoppinglist.domain.PurchaseUpdateResult;
import com.grocerly.shoppinglist.domain.ShoppingList;
import com.grocerly.shoppinglist.domain.ShoppingListItem;
import com.grocerly.shoppinglist.domain.ShoppingListStatus;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface ShoppingListRepository {
    List<ShoppingList> findAll(String householdId, ShoppingListStatus statusFilter);

    Optional<ShoppingList> findById(String householdId, String listId);

    void save(ShoppingList list);

    void updateMetadata(String householdId, String listId, String name, String targetStoreId, boolean updateName, boolean updateStore);

    void addItemIfAbsentInTransaction(String householdId, String listId, ShoppingListItem item);

    void putItem(String householdId, String listId, ShoppingListItem item);

    PurchaseUpdateResult setPurchasedInTransaction(
            String householdId,
            String listId,
            String itemId,
            boolean isPurchased,
            Instant now,
            String fallbackItemName
    );

    void removeItem(String householdId, String listId, String itemId);

    PushResult addMissingItemsInTransaction(String householdId, String listId, List<ShoppingListItem> candidates);

    void markArchived(String householdId, String listId, Instant completedAt);

    void delete(String householdId, String listId);
}
