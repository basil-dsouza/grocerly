package com.grocerly.identity.infrastructure;

import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.FieldPath;
import com.google.cloud.firestore.FieldValue;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.QuerySnapshot;
import com.grocerly.identity.application.UserRepository;
import com.grocerly.identity.domain.UserAccount;
import com.grocerly.shared.FirestoreFuture;
import com.grocerly.shared.HouseholdRole;
import org.springframework.stereotype.Repository;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

@Repository
public class FirestoreUserRepository implements UserRepository {

    private static final String COLLECTION = "users";
    private final Firestore firestore;

    public FirestoreUserRepository(Firestore firestore) {
        this.firestore = firestore;
    }

    @Override
    public Optional<UserAccount> findById(String userId) {
        DocumentSnapshot snap = FirestoreFuture.await(firestore.collection(COLLECTION).document(userId).get());
        return snap.exists() ? Optional.of(toDomain(snap)) : Optional.empty();
    }

    @Override
    public Optional<UserAccount> findByGoogleSub(String googleSub) {
        if (googleSub == null || googleSub.isBlank()) {
            return Optional.empty();
        }
        QuerySnapshot qs = FirestoreFuture.await(
                firestore.collection(COLLECTION).whereEqualTo("googleSub", googleSub).limit(1).get()
        );
        return qs.getDocuments().isEmpty() ? Optional.empty() : Optional.of(toDomain(qs.getDocuments().getFirst()));
    }

    @Override
    public Optional<UserAccount> findByEmail(String email) {
        if (email == null || email.isBlank()) {
            return Optional.empty();
        }
        QuerySnapshot qs = FirestoreFuture.await(
                firestore.collection(COLLECTION).whereEqualTo("email", email.toLowerCase()).limit(1).get()
        );
        return qs.getDocuments().isEmpty() ? Optional.empty() : Optional.of(toDomain(qs.getDocuments().getFirst()));
    }

    @Override
    public void save(UserAccount user) {
        Map<String, String> memberships = new LinkedHashMap<>();
        user.memberships().forEach((k, v) -> memberships.put(k, v.name()));

        Map<String, Object> doc = new HashMap<>();
        doc.put("googleSub", user.googleSub() != null ? user.googleSub() : "");
        doc.put("email", user.email().toLowerCase());
        doc.put("displayName", user.displayName());
        doc.put("isSuperAdmin", user.superAdmin());
        doc.put("memberships", memberships);

        FirestoreFuture.await(firestore.collection(COLLECTION).document(user.userId()).set(doc));
    }

    @Override
    public void setMembership(String userId, String householdId, HouseholdRole role) {
        FirestoreFuture.await(
                firestore.collection(COLLECTION).document(userId)
                        .update(FieldPath.of("memberships", householdId), role.name())
        );
    }

    @Override
    public void removeMembership(String userId, String householdId) {
        FirestoreFuture.await(
                firestore.collection(COLLECTION).document(userId)
                        .update(FieldPath.of("memberships", householdId), FieldValue.delete())
        );
    }

    @SuppressWarnings("unchecked")
    private UserAccount toDomain(DocumentSnapshot snap) {
        Map<String, Object> raw = (Map<String, Object>) snap.get("memberships");
        Map<String, HouseholdRole> memberships = new LinkedHashMap<>();
        if (raw != null) {
            raw.forEach((hhId, roleObj) -> {
                if (roleObj != null) {
                    memberships.put(hhId, HouseholdRole.valueOf(roleObj.toString()));
                }
            });
        }
        return new UserAccount(
                snap.getId(),
                snap.getString("googleSub"),
                snap.getString("email"),
                snap.getString("displayName"),
                Boolean.TRUE.equals(snap.getBoolean("isSuperAdmin")),
                memberships
        );
    }
}
