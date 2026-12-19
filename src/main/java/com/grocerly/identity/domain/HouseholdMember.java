package com.grocerly.identity.domain;

import com.grocerly.shared.HouseholdRole;

public record HouseholdMember(
        String userId,
        String email,
        String displayName,
        HouseholdRole role
) {
}
