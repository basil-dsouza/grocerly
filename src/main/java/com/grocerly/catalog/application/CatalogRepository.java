package com.grocerly.catalog.application;

import com.grocerly.catalog.domain.HouseholdItem;
import com.grocerly.catalog.domain.ItemCategory;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface CatalogRepository {
    List<HouseholdItem> findAllItems(String householdId, boolean includeDeleted);

    Optional<HouseholdItem> findItem(String householdId, String itemId);

    List<HouseholdItem> findItemsByIds(String householdId, Collection<String> itemIds);

    void saveItem(String householdId, HouseholdItem item);

    void softDeleteItem(String householdId, String itemId);

    List<ItemCategory> findAllCategories(String householdId);

    Optional<ItemCategory> findCategoryByName(String householdId, String name);

    Optional<ItemCategory> findCategoryById(String householdId, String categoryId);

    void saveCategory(String householdId, ItemCategory category);

    void deleteCategory(String householdId, String categoryId);
}
