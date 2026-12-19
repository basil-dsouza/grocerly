package com.grocerly.catalog.infrastructure;

import com.google.cloud.firestore.CollectionReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.Query;
import com.google.cloud.firestore.QuerySnapshot;
import com.grocerly.catalog.application.CatalogRepository;
import com.grocerly.catalog.domain.HouseholdItem;
import com.grocerly.catalog.domain.ItemCategory;
import com.grocerly.shared.FirestoreFuture;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Repository
public class FirestoreCatalogRepository implements CatalogRepository {

    private final Firestore firestore;

    public FirestoreCatalogRepository(Firestore firestore) {
        this.firestore = firestore;
    }

    private CollectionReference itemsCollection(String householdId) {
        return firestore.collection("households").document(householdId).collection("catalog");
    }

    private CollectionReference categoriesCollection(String householdId) {
        return firestore.collection("households").document(householdId).collection("categories");
    }

    @Override
    public List<HouseholdItem> findAllItems(String householdId, boolean includeDeleted) {
        Query query = includeDeleted
                ? itemsCollection(householdId)
                : itemsCollection(householdId).whereEqualTo("isDeleted", false);
        QuerySnapshot qs = FirestoreFuture.await(query.get());
        List<HouseholdItem> items = new ArrayList<>();
        for (DocumentSnapshot doc : qs.getDocuments()) {
            items.add(toItem(doc));
        }
        return items;
    }

    @Override
    public Optional<HouseholdItem> findItem(String householdId, String itemId) {
        DocumentSnapshot snap = FirestoreFuture.await(itemsCollection(householdId).document(itemId).get());
        return snap.exists() ? Optional.of(toItem(snap)) : Optional.empty();
    }

    @Override
    public List<HouseholdItem> findItemsByIds(String householdId, Collection<String> itemIds) {
        List<HouseholdItem> results = new ArrayList<>();
        for (String id : itemIds) {
            findItem(householdId, id).ifPresent(results::add);
        }
        return results;
    }

    @Override
    public void saveItem(String householdId, HouseholdItem item) {
        Map<String, Object> doc = new HashMap<>();
        doc.put("name", item.name());
        doc.put("categoryId", item.categoryId() != null ? item.categoryId() : "");
        doc.put("categoryName", item.categoryName() != null ? item.categoryName() : "");
        doc.put("defaultNotes", item.defaultNotes() != null ? item.defaultNotes() : "");
        doc.put("isDeleted", item.isDeleted());
        doc.put("createdAt", item.createdAt().toString());
        FirestoreFuture.await(itemsCollection(householdId).document(item.itemId()).set(doc));
    }

    @Override
    public void softDeleteItem(String householdId, String itemId) {
        FirestoreFuture.await(itemsCollection(householdId).document(itemId).update("isDeleted", true));
    }

    @Override
    public List<ItemCategory> findAllCategories(String householdId) {
        QuerySnapshot qs = FirestoreFuture.await(categoriesCollection(householdId).get());
        List<ItemCategory> categories = new ArrayList<>();
        for (DocumentSnapshot doc : qs.getDocuments()) {
            categories.add(new ItemCategory(doc.getId(), doc.getString("name")));
        }
        return categories;
    }

    @Override
    public Optional<ItemCategory> findCategoryByName(String householdId, String name) {
        return findAllCategories(householdId).stream()
                .filter(c -> c.name() != null && c.name().equalsIgnoreCase(name))
                .findFirst();
    }

    @Override
    public Optional<ItemCategory> findCategoryById(String householdId, String categoryId) {
        DocumentSnapshot snap = FirestoreFuture.await(categoriesCollection(householdId).document(categoryId).get());
        return snap.exists() ? Optional.of(new ItemCategory(snap.getId(), snap.getString("name"))) : Optional.empty();
    }

    @Override
    public void saveCategory(String householdId, ItemCategory category) {
        FirestoreFuture.await(categoriesCollection(householdId).document(category.categoryId()).set(Map.of("name", category.name())));
    }

    @Override
    public void deleteCategory(String householdId, String categoryId) {
        FirestoreFuture.await(categoriesCollection(householdId).document(categoryId).delete());
    }

    private HouseholdItem toItem(DocumentSnapshot snap) {
        String createdAtStr = snap.getString("createdAt");
        return new HouseholdItem(
                snap.getId(),
                snap.getString("name"),
                snap.getString("categoryId"),
                snap.getString("categoryName"),
                snap.getString("defaultNotes"),
                Boolean.TRUE.equals(snap.getBoolean("isDeleted")),
                createdAtStr != null ? Instant.parse(createdAtStr) : Instant.now()
        );
    }
}
