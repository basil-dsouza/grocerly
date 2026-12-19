package com.grocerly.identity.application;

import com.grocerly.identity.domain.UserAccount;
import com.grocerly.shared.HouseholdRole;

import java.util.Optional;

public interface UserRepository {
    Optional<UserAccount> findById(String userId);

    Optional<UserAccount> findByGoogleSub(String googleSub);

    Optional<UserAccount> findByEmail(String email);

    void save(UserAccount user);

    void setMembership(String userId, String householdId, HouseholdRole role);

    void removeMembership(String userId, String householdId);
}
