package com.grocerly.identity;

import com.grocerly.shared.AuthenticatedUser;

import java.util.Optional;

public interface CurrentUserProvider {
    AuthenticatedUser requireCurrentUser();

    Optional<AuthenticatedUser> getCurrentUserOptional();
}
