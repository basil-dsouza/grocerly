package com.grocerly.store;

public record AisleMappingView(
        String aisleLabel,
        int sortOrder,
        boolean excluded
) {
}
