package com.grocerly.shoppinglist.infrastructure;

import com.google.cloud.firestore.CollectionReference;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.FieldPath;
import com.google.cloud.firestore.FieldValue;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.Query;
import com.google.cloud.firestore.QuerySnapshot;
import com.grocerly.shared.ConflictException;
import com.grocerly.shared.FirestoreFuture;
import com.grocerly.shared.ResourceNotFoundException;
import com.grocerly.shoppinglist.ShoppingListPushApi.PushResult;
import com.grocerly.shoppinglist.application.ShoppingListRepository;
import com.grocerly.shoppinglist.domain.PurchaseUpdateResult;
import com.grocerly.shoppinglist.domain.ShoppingList;
import com.grocerly.shoppinglist.domain.ShoppingListItem;
import com.grocerly.shoppinglist.domain.ShoppingListStatus;
import com.grocerly.shoppinglist.domain.SyncConflictNotice;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Repository
public class FirestoreShoppingListRepository implements ShoppingListRepository {

    private final Firestore firestore;

    public FirestoreShoppingListRepository(Firestore firestore) {
        this.firestore = firestore;
    }

    private CollectionReference listsCollection(String householdId) {
        return firestore.collection("households").document(householdId).collection("shoppingLists");
    }

    private DocumentReference listDoc(String householdId, String listId) {
        return listsCollection(householdId).document(listId);
    }

    @Override
    public List<ShoppingList> findAll(String householdId, ShoppingListStatus statusFilter) {
        Query query = statusFilter != null
                ? listsCollection(householdId).whereEqualTo("status", statusFilter.name())
                : listsCollection(householdId);
        QuerySnapshot qs = FirestoreFuture.await(query.get());
        List<ShoppingList> results = new ArrayList<>();
        for (DocumentSnapshot doc : qs.getDocuments()) {
            results.add(toDomain(householdId, doc));
        }
        return results;
    }

    @Override
    public Optional<ShoppingList> findById(String householdId, String listId) {
        DocumentSnapshot snap = FirestoreFuture.await(listDoc(householdId, listId).get());
        return snap.exists() ? Optional.of(toDomain(householdId, snap)) : Optional.empty();
    }

    @Override
    public void save(ShoppingList list) {
        Map<String, Object> itemsMap = new LinkedHashMap<>();
        if (list.items() != null) {
            list.items().forEach((itemId, item) -> itemsMap.put(itemId, toItemMap(item)));
        }

        Map<String, Object> doc = new HashMap<>();
        doc.put("name", list.name());
        doc.put("status", list.status().name());
        doc.put("targetStoreId", list.targetStoreId());
        doc.put("createdAt", list.createdAt().toString());
        doc.put("completedAt", list.completedAt() != null ? list.completedAt().toString() : null);
        doc.put("items", itemsMap);

        FirestoreFuture.await(listDoc(list.householdId(), list.listId()).set(doc));
    }

    @Override
    public void updateMetadata(
            String householdId,
            String listId,
            String name,
            String targetStoreId,
            boolean updateName,
            boolean updateStore
    ) {
        Map<String, Object> updates = new HashMap<>();
        if (updateName) {
            updates.put("name", name);
        }
        if (updateStore) {
            updates.put("targetStoreId", targetStoreId);
        }
        if (!updates.isEmpty()) {
            FirestoreFuture.await(listDoc(householdId, listId).update(updates));
        }
    }

    @Override
    public void addItemIfAbsentInTransaction(String householdId, String listId, ShoppingListItem item) {
        DocumentReference ref = listDoc(householdId, listId);
        FirestoreFuture.await(firestore.runTransaction(tx -> {
            DocumentSnapshot snap = tx.get(ref).get();
            if (!snap.exists()) {
                throw new ResourceNotFoundException("Shopping list not found");
            }
            if (!ShoppingListStatus.ACTIVE.name().equals(snap.getString("status"))) {
                throw new ConflictException("LIST_ARCHIVED", "Cannot modify an archived shopping list");
            }
            Map<String, Object> items = getItemsMap(snap);
            if (items.containsKey(item.itemId())) {
                throw new ConflictException("DUPLICATE_ITEM", "Item is already on this shopping list");
            }
            tx.update(ref, FieldPath.of("items", item.itemId()), toItemMap(item));
            return null;
        }));
    }

    @Override
    public void putItem(String householdId, String listId, ShoppingListItem item) {
        FirestoreFuture.await(
                listDoc(householdId, listId).update(FieldPath.of("items", item.itemId()), toItemMap(item))
        );
    }

    @Override
    public PurchaseUpdateResult setPurchasedInTransaction(
            String householdId,
            String listId,
            String itemId,
            boolean isPurchased,
            Instant now,
            String fallbackItemName
    ) {
        DocumentReference ref = listDoc(householdId, listId);
        return FirestoreFuture.await(firestore.runTransaction(tx -> {
            DocumentSnapshot snap = tx.get(ref).get();
            if (!snap.exists()) {
                throw new ResourceNotFoundException("Shopping list not found");
            }
            if (!ShoppingListStatus.ACTIVE.name().equals(snap.getString("status"))) {
                throw new ConflictException("LIST_ARCHIVED", "Cannot modify an archived shopping list");
            }
            Map<String, Object> items = getItemsMap(snap);
            Object rawItem = items.get(itemId);
            if (!(rawItem instanceof Map<?, ?> itemMap)) {
                String resolvedName = (fallbackItemName != null && !fallbackItemName.isBlank())
                        ? fallbackItemName
                        : itemId;
                SyncConflictNotice notice = new SyncConflictNotice(
                        "ITEM_REMOVED_REMOTELY",
                        itemId,
                        resolvedName,
                        "Synced: '" + resolvedName + "' was removed by another member while you were offline"
                );
                return new PurchaseUpdateResult(false, null, notice);
            }

            Instant purchasedAt = isPurchased ? now : null;
            tx.update(
                    ref,
                    FieldPath.of("items", itemId, "isPurchased"), isPurchased,
                    FieldPath.of("items", itemId, "purchasedAt"), purchasedAt != null ? purchasedAt.toString() : null,
                    FieldPath.of("items", itemId, "updatedAt"), now.toString()
            );

            ShoppingListItem existing = toItem(itemId, itemMap);
            ShoppingListItem updated = new ShoppingListItem(
                    existing.itemId(),
                    existing.name(),
                    existing.categoryId(),
                    existing.categoryName(),
                    existing.quantity(),
                    existing.notes(),
                    isPurchased,
                    purchasedAt,
                    now
            );
            return new PurchaseUpdateResult(true, updated, null);
        }));
    }

    @Override
    public void removeItem(String householdId, String listId, String itemId) {
        FirestoreFuture.await(
                listDoc(householdId, listId).update(FieldPath.of("items", itemId), FieldValue.delete())
        );
    }

    @Override
    public PushResult addMissingItemsInTransaction(
            String householdId,
            String listId,
            List<ShoppingListItem> candidates
    ) {
        DocumentReference ref = listDoc(householdId, listId);
        return FirestoreFuture.await(firestore.runTransaction(tx -> {
            DocumentSnapshot snap = tx.get(ref).get();
            if (!snap.exists()) {
                throw new ResourceNotFoundException("Shopping list not found");
            }
            if (!ShoppingListStatus.ACTIVE.name().equals(snap.getString("status"))) {
                throw new ConflictException("LIST_ARCHIVED", "Cannot push items onto an archived shopping list");
            }
            Map<String, Object> existingItems = getItemsMap(snap);
            int added = 0;
            int skipped = 0;
            List<Object> extraArgs = new ArrayList<>();
            FieldPath firstPath = null;
            Object firstValue = null;

            for (ShoppingListItem item : candidates) {
                if (existingItems.containsKey(item.itemId())) {
                    skipped++;
                    continue;
                }
                existingItems.put(item.itemId(), toItemMap(item));
                FieldPath fp = FieldPath.of("items", item.itemId());
                if (firstPath == null) {
                    firstPath = fp;
                    firstValue = toItemMap(item);
                } else {
                    extraArgs.add(fp);
                    extraArgs.add(toItemMap(item));
                }
                added++;
            }

            if (firstPath != null) {
                tx.update(ref, firstPath, firstValue, extraArgs.toArray());
            }
            return new PushResult(added, skipped);
        }));
    }

    @Override
    public void markArchived(String householdId, String listId, Instant completedAt) {
        FirestoreFuture.await(
                listDoc(householdId, listId).update(
                        "status", ShoppingListStatus.ARCHIVED.name(),
                        "completedAt", completedAt.toString()
                )
        );
    }

    @Override
    public void delete(String householdId, String listId) {
        FirestoreFuture.await(listDoc(householdId, listId).delete());
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> getItemsMap(DocumentSnapshot snap) {
        Object raw = snap.get("items");
        if (raw instanceof Map<?, ?> m) {
            return new LinkedHashMap<>((Map<String, Object>) m);
        }
        return new LinkedHashMap<>();
    }

    private Map<String, Object> toItemMap(ShoppingListItem item) {
        Map<String, Object> m = new HashMap<>();
        m.put("name", item.name());
        m.put("categoryId", item.categoryId() != null ? item.categoryId() : "");
        m.put("categoryName", item.categoryName() != null ? item.categoryName() : "");
        m.put("quantity", item.quantity() != null && !item.quantity().isBlank() ? item.quantity() : "1");
        m.put("notes", item.notes() != null ? item.notes() : "");
        m.put("isPurchased", item.isPurchased());
        m.put("purchasedAt", item.purchasedAt() != null ? item.purchasedAt().toString() : null);
        m.put("updatedAt", item.updatedAt() != null ? item.updatedAt().toString() : Instant.now().toString());
        return m;
    }

    private ShoppingList toDomain(String householdId, DocumentSnapshot snap) {
        Map<String, Object> rawItems = getItemsMap(snap);
        Map<String, ShoppingListItem> items = new LinkedHashMap<>();
        rawItems.forEach((itemId, val) -> {
            if (val instanceof Map<?, ?> m) {
                items.put(itemId, toItem(itemId, m));
            }
        });
        String statusStr = snap.getString("status");
        ShoppingListStatus status = statusStr != null
                ? ShoppingListStatus.valueOf(statusStr)
                : ShoppingListStatus.ACTIVE;
        String createdAtStr = snap.getString("createdAt");
        String completedAtStr = snap.getString("completedAt");

        return new ShoppingList(
                snap.getId(),
                householdId,
                snap.getString("name"),
                status,
                snap.getString("targetStoreId"),
                createdAtStr != null ? Instant.parse(createdAtStr) : Instant.now(),
                completedAtStr != null ? Instant.parse(completedAtStr) : null,
                items
        );
    }

    private ShoppingListItem toItem(String itemId, Map<?, ?> m) {
        String purchasedAtStr = m.get("purchasedAt") != null ? String.valueOf(m.get("purchasedAt")) : null;
        String updatedAtStr = m.get("updatedAt") != null ? String.valueOf(m.get("updatedAt")) : null;
        return new ShoppingListItem(
                itemId,
                m.get("name") != null ? String.valueOf(m.get("name")) : itemId,
                m.get("categoryId") != null ? String.valueOf(m.get("categoryId")) : "",
                m.get("categoryName") != null ? String.valueOf(m.get("categoryName")) : "",
                m.get("quantity") != null ? String.valueOf(m.get("quantity")) : "1",
                m.get("notes") != null ? String.valueOf(m.get("notes")) : "",
                Boolean.TRUE.equals(m.get("isPurchased")),
                purchasedAtStr != null && !purchasedAtStr.isBlank() ? Instant.parse(purchasedAtStr) : null,
                updatedAtStr != null && !updatedAtStr.isBlank() ? Instant.parse(updatedAtStr) : Instant.now()
        );
    }
}
