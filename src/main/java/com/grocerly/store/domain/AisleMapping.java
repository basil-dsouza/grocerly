package com.grocerly.store.domain;

public record AisleMapping(
        String aisleLabel,
        int sortOrder,
        boolean excluded
) {
}
