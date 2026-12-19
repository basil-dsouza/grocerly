package com.grocerly.identity.application;

import com.grocerly.identity.domain.Household;
import com.grocerly.identity.domain.HouseholdMember;

import java.util.Optional;

public interface HouseholdRepository {
    Optional<Household> findById(String householdId);

    void save(Household household);

    void updateName(String householdId, String name);

    void putMember(String householdId, HouseholdMember member);

    void removeMember(String householdId, String userId);

    void addAttachedStore(String householdId, String storeId);

    void removeAttachedStore(String householdId, String storeId);

    void delete(String householdId);
}
