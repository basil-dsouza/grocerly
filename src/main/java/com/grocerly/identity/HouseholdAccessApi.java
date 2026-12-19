package com.grocerly.identity;

import com.grocerly.shared.HouseholdRole;

import java.util.List;
import java.util.Optional;

/**
 * Public module API exposed by {@code identity} for tenant authorization and store attachment lookups.
 */
public interface HouseholdAccessApi {

    HouseholdRole requireRole(String userId, String householdId, HouseholdRole minimumRole);

    Optional<HouseholdRole> getRole(String userId, String householdId);

    boolean isMember(String userId, String householdId);

    String getHouseholdName(String householdId);

    List<String> getAttachedStoreIds(String householdId);

    List<String> getMemberHouseholdIds(String userId);

    void attachStoreToHousehold(String householdId, String storeId);

    void detachStoreFromHousehold(String householdId, String storeId);
}
