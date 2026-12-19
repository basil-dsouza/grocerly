package com.grocerly.store;

import java.util.Optional;

public interface StoreLookupApi {
    Optional<StoreLayoutView> getStoreForHousehold(String householdId, String storeId);
}
