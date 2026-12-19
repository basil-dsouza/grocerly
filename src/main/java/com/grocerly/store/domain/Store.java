package com.grocerly.store.domain;

import java.util.Map;

public record Store(
        String storeId,
        String name,
        String ownerUserId,
        String householdId,
        boolean isPublic,
        Map<String, AisleMapping> aisleDirectory
) {
}
