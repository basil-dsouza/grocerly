package com.grocerly.shared;

public enum HouseholdRole {
    SHOPPER(1),
    MANAGER(2),
    ADMIN(3);

    private final int level;

    HouseholdRole(int level) {
        this.level = level;
    }

    public boolean atLeast(HouseholdRole required) {
        return this.level >= required.level;
    }
}
