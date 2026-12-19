package com.grocerly.identity.domain;

import com.grocerly.shared.HouseholdRole;

import java.time.Instant;
import java.util.List;
import java.util.Map;

public record Household(
        String householdId,
        String name,
        String createdBy,
        Instant createdAt,
        Map<String, HouseholdMember> members,
        List<String> attachedStoreIds
) {
    public long adminCount() {
        return members.values().stream()
                .filter(m -> m.role() == HouseholdRole.ADMIN)
                .count();
    }
}
