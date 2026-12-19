package com.grocerly.pantry.infrastructure;

import com.google.cloud.firestore.CollectionReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.QuerySnapshot;
import com.grocerly.pantry.application.PantryRepository;
import com.grocerly.pantry.domain.PantryEntry;
import com.grocerly.shared.FirestoreFuture;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Repository
public class FirestorePantryRepository implements PantryRepository {

    private final Firestore firestore;

    public FirestorePantryRepository(Firestore firestore) {
        this.firestore = firestore;
    }

    private CollectionReference pantryCollection(String householdId) {
        return firestore.collection("households").document(householdId).collection("pantry");
    }

    @Override
    public List<PantryEntry> findAll(String householdId) {
        QuerySnapshot qs = FirestoreFuture.await(pantryCollection(householdId).get());
        List<PantryEntry> results = new ArrayList<>();
        for (DocumentSnapshot doc : qs.getDocuments()) {
            results.add(toDomain(doc));
        }
        return results;
    }

    @Override
    public Optional<PantryEntry> findById(String householdId, String itemId) {
        DocumentSnapshot snap = FirestoreFuture.await(pantryCollection(householdId).document(itemId).get());
        return snap.exists() ? Optional.of(toDomain(snap)) : Optional.empty();
    }

    @Override
    public void save(String householdId, PantryEntry entry) {
        Map<String, Object> doc = new HashMap<>();
        doc.put("isRequiredForPurchase", entry.isRequiredForPurchase());
        doc.put("notes", entry.notes() != null ? entry.notes() : "");
        doc.put("updatedAt", entry.updatedAt().toString());
        FirestoreFuture.await(pantryCollection(householdId).document(entry.itemId()).set(doc));
    }

    @Override
    public void updateFlags(
            String householdId,
            String itemId,
            boolean isRequiredForPurchase,
            String notes,
            Instant updatedAt
    ) {
        Map<String, Object> updates = new HashMap<>();
        updates.put("isRequiredForPurchase", isRequiredForPurchase);
        updates.put("notes", notes != null ? notes : "");
        updates.put("updatedAt", updatedAt.toString());
        FirestoreFuture.await(pantryCollection(householdId).document(itemId).update(updates));
    }

    @Override
    public void delete(String householdId, String itemId) {
        FirestoreFuture.await(pantryCollection(householdId).document(itemId).delete());
    }

    private PantryEntry toDomain(DocumentSnapshot snap) {
        String updatedAtStr = snap.getString("updatedAt");
        return new PantryEntry(
                snap.getId(),
                Boolean.TRUE.equals(snap.getBoolean("isRequiredForPurchase")),
                snap.getString("notes") != null ? snap.getString("notes") : "",
                updatedAtStr != null ? Instant.parse(updatedAtStr) : Instant.now()
        );
    }
}
