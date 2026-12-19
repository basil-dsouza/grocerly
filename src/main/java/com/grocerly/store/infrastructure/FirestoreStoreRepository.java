package com.grocerly.store.infrastructure;

import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.QuerySnapshot;
import com.grocerly.shared.FirestoreFuture;
import com.grocerly.store.application.StoreRepository;
import com.grocerly.store.domain.AisleMapping;
import com.grocerly.store.domain.Store;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Repository
public class FirestoreStoreRepository implements StoreRepository {

    private static final String COLLECTION = "stores";
    private final Firestore firestore;

    public FirestoreStoreRepository(Firestore firestore) {
        this.firestore = firestore;
    }

    @Override
    public Optional<Store> findById(String storeId) {
        DocumentSnapshot snap = FirestoreFuture.await(firestore.collection(COLLECTION).document(storeId).get());
        return snap.exists() ? Optional.of(toDomain(snap)) : Optional.empty();
    }

    @Override
    public List<Store> findPublic() {
        QuerySnapshot qs = FirestoreFuture.await(
                firestore.collection(COLLECTION).whereEqualTo("isPublic", true).get()
        );
        return toList(qs);
    }

    @Override
    public List<Store> findByOwner(String ownerUserId) {
        QuerySnapshot qs = FirestoreFuture.await(
                firestore.collection(COLLECTION).whereEqualTo("ownerUserId", ownerUserId).get()
        );
        return toList(qs);
    }

    @Override
    public List<Store> findByHouseholdId(String householdId) {
        QuerySnapshot qs = FirestoreFuture.await(
                firestore.collection(COLLECTION).whereEqualTo("householdId", householdId).get()
        );
        return toList(qs);
    }

    @Override
    public void save(Store store) {
        Map<String, Object> directoryMap = new LinkedHashMap<>();
        if (store.aisleDirectory() != null) {
            store.aisleDirectory().forEach((categoryName, mapping) -> {
                Map<String, Object> entry = new HashMap<>();
                entry.put("aisleLabel", mapping.aisleLabel() != null ? mapping.aisleLabel() : "");
                entry.put("sortOrder", mapping.sortOrder());
                entry.put("isExcluded", mapping.excluded());
                directoryMap.put(categoryName, entry);
            });
        }

        Map<String, Object> doc = new HashMap<>();
        doc.put("name", store.name());
        doc.put("ownerUserId", store.ownerUserId());
        doc.put("householdId", store.householdId());
        doc.put("isPublic", store.isPublic());
        doc.put("aisleDirectory", directoryMap);

        FirestoreFuture.await(firestore.collection(COLLECTION).document(store.storeId()).set(doc));
    }

    @Override
    public void updateHouseholdId(String storeId, String householdId) {
        FirestoreFuture.await(firestore.collection(COLLECTION).document(storeId).update("householdId", householdId));
    }

    @Override
    public void delete(String storeId) {
        FirestoreFuture.await(firestore.collection(COLLECTION).document(storeId).delete());
    }

    private List<Store> toList(QuerySnapshot qs) {
        List<Store> results = new ArrayList<>();
        for (DocumentSnapshot doc : qs.getDocuments()) {
            results.add(toDomain(doc));
        }
        return results;
    }

    @SuppressWarnings("unchecked")
    private Store toDomain(DocumentSnapshot snap) {
        Map<String, Object> rawDir = (Map<String, Object>) snap.get("aisleDirectory");
        Map<String, AisleMapping> directory = new LinkedHashMap<>();
        if (rawDir != null) {
            rawDir.forEach((categoryName, val) -> {
                if (val instanceof Map<?, ?> m) {
                    String aisleLabel = m.get("aisleLabel") != null ? String.valueOf(m.get("aisleLabel")) : "";
                    int sortOrder = m.get("sortOrder") instanceof Number n ? n.intValue() : 0;
                    Object excludedRaw = m.containsKey("isExcluded") ? m.get("isExcluded") : m.get("excluded");
                    boolean excluded = Boolean.TRUE.equals(excludedRaw);
                    directory.put(categoryName, new AisleMapping(aisleLabel, sortOrder, excluded));
                }
            });
        }
        return new Store(
                snap.getId(),
                snap.getString("name"),
                snap.getString("ownerUserId"),
                snap.getString("householdId"),
                Boolean.TRUE.equals(snap.getBoolean("isPublic")),
                directory
        );
    }
}
