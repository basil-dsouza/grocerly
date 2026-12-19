package com.grocerly.store.application;

import com.grocerly.store.domain.Store;

import java.util.List;
import java.util.Optional;

public interface StoreRepository {
    Optional<Store> findById(String storeId);

    List<Store> findPublic();

    List<Store> findByOwner(String ownerUserId);

    List<Store> findByHouseholdId(String householdId);

    void save(Store store);

    void updateHouseholdId(String storeId, String householdId);

    void delete(String storeId);
}
