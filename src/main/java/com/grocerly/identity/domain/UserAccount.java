package com.grocerly.identity.domain;

import com.grocerly.shared.HouseholdRole;

import java.util.Map;

public record UserAccount(
        String userId,
        String googleSub,
        String email,
        String displayName,
        boolean superAdmin,
        Map<String, HouseholdRole> memberships
) {
}
