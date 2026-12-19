package com.grocerly.shared;

public record AuthenticatedUser(
        String userId,
        String email,
        String displayName,
        boolean superAdmin
) {
}
