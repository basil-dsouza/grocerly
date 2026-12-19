package com.grocerly.store.application;

import com.grocerly.identity.CurrentUserProvider;
import com.grocerly.identity.HouseholdAccessApi;
import com.grocerly.shared.AuthenticatedUser;
import com.grocerly.shared.BadRequestException;
import com.grocerly.shared.ForbiddenException;
import com.grocerly.shared.HouseholdRole;
import com.grocerly.shared.ResourceNotFoundException;
import com.grocerly.store.AisleMappingView;
import com.grocerly.store.StoreLayoutView;
import com.grocerly.store.StoreLookupApi;
import com.grocerly.store.domain.AisleMapping;
import com.grocerly.store.domain.Store;
import org.springframework.stereotype.Service;

import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
public class StoreService implements StoreLookupApi {

    private final StoreRepository storeRepository;
    private final HouseholdAccessApi householdAccessApi;
    private final CurrentUserProvider currentUserProvider;

    public StoreService(
            StoreRepository storeRepository,
            HouseholdAccessApi householdAccessApi,
            CurrentUserProvider currentUserProvider
    ) {
        this.storeRepository = storeRepository;
        this.householdAccessApi = householdAccessApi;
        this.currentUserProvider = currentUserProvider;
    }

    public List<Store> listAccessibleStores() {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        Map<String, Store> accessible = new LinkedHashMap<>();

        for (Store s : storeRepository.findPublic()) {
            accessible.put(s.storeId(), s);
        }
        for (Store s : storeRepository.findByOwner(user.userId())) {
            accessible.put(s.storeId(), s);
        }
        List<String> householdIds = householdAccessApi.getMemberHouseholdIds(user.userId());
        for (String hhId : householdIds) {
            for (Store s : storeRepository.findByHouseholdId(hhId)) {
                accessible.put(s.storeId(), s);
            }
            for (String attachedStoreId : householdAccessApi.getAttachedStoreIds(hhId)) {
                if (!accessible.containsKey(attachedStoreId)) {
                    storeRepository.findById(attachedStoreId).ifPresent(s -> accessible.put(s.storeId(), s));
                }
            }
        }

        return accessible.values().stream()
                .sorted(Comparator.comparing(Store::name, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    public List<Store> listHouseholdStores(String householdId) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.SHOPPER);
        List<String> attachedIds = householdAccessApi.getAttachedStoreIds(householdId);
        Map<String, Store> stores = new LinkedHashMap<>();
        for (String id : attachedIds) {
            storeRepository.findById(id).ifPresent(s -> stores.put(s.storeId(), s));
        }
        return stores.values().stream()
                .sorted(Comparator.comparing(Store::name, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    public Store getStore(String storeId) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        Store store = storeRepository.findById(storeId)
                .orElseThrow(() -> new ResourceNotFoundException("Store not found"));
        if (!canView(user, store)) {
            throw new ForbiddenException("You do not have access to this store");
        }
        return store;
    }

    public Store createStore(String name, boolean isPublic, Map<String, AisleMapping> aisleDirectory) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        String trimmedName = requireName(name);
        String storeId = "store-" + UUID.randomUUID().toString().substring(0, 12);
        Store store = new Store(
                storeId,
                trimmedName,
                user.userId(),
                null,
                isPublic,
                normalizeAisleDirectory(aisleDirectory)
        );
        storeRepository.save(store);
        return store;
    }

    public Store updateStore(String storeId, String name, Boolean isPublic, Map<String, AisleMapping> aisleDirectory) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        Store existing = storeRepository.findById(storeId)
                .orElseThrow(() -> new ResourceNotFoundException("Store not found"));
        if (!canEdit(user, existing)) {
            throw new ForbiddenException("Only the store owner or a system admin can update this store");
        }
        String nextName = name != null ? requireName(name) : existing.name();
        boolean nextPublic = isPublic != null ? isPublic : existing.isPublic();
        Map<String, AisleMapping> nextDirectory = aisleDirectory != null
                ? normalizeAisleDirectory(aisleDirectory)
                : existing.aisleDirectory();
        String nextHouseholdId = nextPublic ? null : existing.householdId();

        Store updated = new Store(
                existing.storeId(),
                nextName,
                existing.ownerUserId(),
                nextHouseholdId,
                nextPublic,
                nextDirectory
        );
        storeRepository.save(updated);
        return updated;
    }

    public void deleteStore(String storeId) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        Store existing = storeRepository.findById(storeId)
                .orElseThrow(() -> new ResourceNotFoundException("Store not found"));
        if (!canEdit(user, existing)) {
            throw new ForbiddenException("Only the store owner or a system admin can delete this store");
        }
        if (existing.householdId() != null && !existing.householdId().isBlank()) {
            householdAccessApi.detachStoreFromHousehold(existing.householdId(), storeId);
        }
        storeRepository.delete(storeId);
    }

    public Store attachStoreToHousehold(String householdId, String storeId) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);

        Store store = storeRepository.findById(storeId)
                .orElseThrow(() -> new ResourceNotFoundException("Store not found"));

        boolean alreadyAttached = householdAccessApi.getAttachedStoreIds(householdId).contains(storeId);
        if (!store.isPublic() && !store.ownerUserId().equals(user.userId()) && !user.superAdmin() && !alreadyAttached) {
            throw new ForbiddenException("You can only attach public stores or your own private stores");
        }

        if (!store.isPublic() && !householdId.equals(store.householdId())) {
            storeRepository.updateHouseholdId(storeId, householdId);
            store = new Store(
                    store.storeId(),
                    store.name(),
                    store.ownerUserId(),
                    householdId,
                    false,
                    store.aisleDirectory()
            );
        }
        householdAccessApi.attachStoreToHousehold(householdId, storeId);
        return store;
    }

    public void detachStoreFromHousehold(String householdId, String storeId) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);

        householdAccessApi.detachStoreFromHousehold(householdId, storeId);
        storeRepository.findById(storeId).ifPresent(store -> {
            if (!store.isPublic() && householdId.equals(store.householdId())) {
                storeRepository.updateHouseholdId(storeId, null);
            }
        });
    }

    @Override
    public Optional<StoreLayoutView> getStoreForHousehold(String householdId, String storeId) {
        if (storeId == null || storeId.isBlank()) {
            return Optional.empty();
        }
        return storeRepository.findById(storeId)
                .filter(store -> store.isPublic()
                        || householdId.equals(store.householdId())
                        || householdAccessApi.getAttachedStoreIds(householdId).contains(storeId))
                .map(this::toView);
    }

    private boolean canView(AuthenticatedUser user, Store store) {
        if (store.isPublic() || user.superAdmin() || user.userId().equals(store.ownerUserId())) {
            return true;
        }
        if (store.householdId() != null && householdAccessApi.isMember(user.userId(), store.householdId())) {
            return true;
        }
        for (String hhId : householdAccessApi.getMemberHouseholdIds(user.userId())) {
            if (householdAccessApi.getAttachedStoreIds(hhId).contains(store.storeId())) {
                return true;
            }
        }
        return false;
    }

    private boolean canEdit(AuthenticatedUser user, Store store) {
        return user.superAdmin() || user.userId().equals(store.ownerUserId());
    }

    private String requireName(String name) {
        if (name == null || name.isBlank()) {
            throw new BadRequestException("Store name is required");
        }
        return name.trim();
    }

    private Map<String, AisleMapping> normalizeAisleDirectory(Map<String, AisleMapping> input) {
        Map<String, AisleMapping> normalized = new LinkedHashMap<>();
        if (input == null) {
            return normalized;
        }
        input.forEach((categoryName, mapping) -> {
            if (categoryName != null && !categoryName.isBlank() && mapping != null) {
                String label = mapping.aisleLabel() != null ? mapping.aisleLabel().trim() : "";
                normalized.put(categoryName.trim(), new AisleMapping(label, mapping.sortOrder(), mapping.excluded()));
            }
        });
        return normalized;
    }

    private StoreLayoutView toView(Store store) {
        Map<String, AisleMappingView> dir = new LinkedHashMap<>();
        store.aisleDirectory().forEach((k, v) ->
                dir.put(k, new AisleMappingView(v.aisleLabel(), v.sortOrder(), v.excluded()))
        );
        return new StoreLayoutView(
                store.storeId(),
                store.name(),
                store.isPublic(),
                store.householdId(),
                dir
        );
    }
}
