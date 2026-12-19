package com.grocerly.identity.infrastructure;

import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.FieldPath;
import com.google.cloud.firestore.FieldValue;
import com.google.cloud.firestore.Firestore;
import com.grocerly.identity.application.HouseholdRepository;
import com.grocerly.identity.domain.Household;
import com.grocerly.identity.domain.HouseholdMember;
import com.grocerly.shared.FirestoreFuture;
import com.grocerly.shared.HouseholdRole;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Repository
public class FirestoreHouseholdRepository implements HouseholdRepository {

    private static final String COLLECTION = "households";
    private final Firestore firestore;

    public FirestoreHouseholdRepository(Firestore firestore) {
        this.firestore = firestore;
    }

    @Override
    public Optional<Household> findById(String householdId) {
        DocumentSnapshot snap = FirestoreFuture.await(firestore.collection(COLLECTION).document(householdId).get());
        return snap.exists() ? Optional.of(toDomain(snap)) : Optional.empty();
    }

    @Override
    public void save(Household household) {
        Map<String, Object> membersMap = new LinkedHashMap<>();
        household.members().forEach((uid, member) -> membersMap.put(uid, toMemberMap(member)));

        Map<String, Object> doc = new HashMap<>();
        doc.put("name", household.name());
        doc.put("createdBy", household.createdBy());
        doc.put("createdAt", household.createdAt().toString());
        doc.put("members", membersMap);
        doc.put("attachedStoreIds", new ArrayList<>(household.attachedStoreIds()));

        FirestoreFuture.await(firestore.collection(COLLECTION).document(household.householdId()).set(doc));
    }

    @Override
    public void updateName(String householdId, String name) {
        FirestoreFuture.await(firestore.collection(COLLECTION).document(householdId).update("name", name));
    }

    @Override
    public void putMember(String householdId, HouseholdMember member) {
        FirestoreFuture.await(
                firestore.collection(COLLECTION).document(householdId)
                        .update(FieldPath.of("members", member.userId()), toMemberMap(member))
        );
    }

    @Override
    public void removeMember(String householdId, String userId) {
        FirestoreFuture.await(
                firestore.collection(COLLECTION).document(householdId)
                        .update(FieldPath.of("members", userId), FieldValue.delete())
        );
    }

    @Override
    public void addAttachedStore(String householdId, String storeId) {
        FirestoreFuture.await(
                firestore.collection(COLLECTION).document(householdId)
                        .update("attachedStoreIds", FieldValue.arrayUnion(storeId))
        );
    }

    @Override
    public void removeAttachedStore(String householdId, String storeId) {
        FirestoreFuture.await(
                firestore.collection(COLLECTION).document(householdId)
                        .update("attachedStoreIds", FieldValue.arrayRemove(storeId))
        );
    }

    @Override
    public void delete(String householdId) {
        FirestoreFuture.await(firestore.collection(COLLECTION).document(householdId).delete());
    }

    private Map<String, Object> toMemberMap(HouseholdMember member) {
        Map<String, Object> m = new HashMap<>();
        m.put("email", member.email());
        m.put("displayName", member.displayName());
        m.put("role", member.role().name());
        return m;
    }

    @SuppressWarnings("unchecked")
    private Household toDomain(DocumentSnapshot snap) {
        Map<String, Object> rawMembers = (Map<String, Object>) snap.get("members");
        Map<String, HouseholdMember> members = new LinkedHashMap<>();
        if (rawMembers != null) {
            rawMembers.forEach((uid, val) -> {
                if (val instanceof Map<?, ?> rawMember) {
                    Map<String, Object> m = (Map<String, Object>) rawMember;
                    String email = String.valueOf(m.getOrDefault("email", ""));
                    String displayName = String.valueOf(m.getOrDefault("displayName", email));
                    String roleStr = String.valueOf(m.getOrDefault("role", "SHOPPER"));
                    members.put(uid, new HouseholdMember(uid, email, displayName, HouseholdRole.valueOf(roleStr)));
                }
            });
        }
        List<String> rawStores = (List<String>) snap.get("attachedStoreIds");
        String createdAtStr = snap.getString("createdAt");
        Instant createdAt = createdAtStr != null ? Instant.parse(createdAtStr) : Instant.now();

        return new Household(
                snap.getId(),
                snap.getString("name"),
                snap.getString("createdBy"),
                createdAt,
                members,
                rawStores != null ? List.copyOf(rawStores) : List.of()
        );
    }
}
