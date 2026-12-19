package com.grocerly.store;

import java.util.Map;

public record StoreLayoutView(
        String storeId,
        String name,
        boolean isPublic,
        String householdId,
        Map<String, AisleMappingView> aisleDirectory
) {
}
