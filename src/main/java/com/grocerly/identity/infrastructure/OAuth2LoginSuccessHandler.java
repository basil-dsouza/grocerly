package com.grocerly.identity.infrastructure;

import com.grocerly.identity.application.IdentityService;
import com.grocerly.identity.domain.UserAccount;
import com.grocerly.shared.AuthenticatedUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.stereotype.Component;

import java.io.IOException;

@Component
public class OAuth2LoginSuccessHandler implements AuthenticationSuccessHandler {

    private final IdentityService identityService;
    private final JwtTokenService jwtTokenService;

    public OAuth2LoginSuccessHandler(IdentityService identityService, JwtTokenService jwtTokenService) {
        this.identityService = identityService;
        this.jwtTokenService = jwtTokenService;
    }

    @Override
    public void onAuthenticationSuccess(
            HttpServletRequest request,
            HttpServletResponse response,
            Authentication authentication
    ) throws IOException {
        OAuth2User principal = (OAuth2User) authentication.getPrincipal();
        String sub = principal.getAttribute("sub");
        String email = principal.getAttribute("email");
        String name = principal.getAttribute("name");

        UserAccount saved = identityService.upsertOAuthUser(
                sub != null ? sub : principal.getName(),
                email != null ? email : principal.getName(),
                name
        );

        AuthenticatedUser sessionUser = new AuthenticatedUser(
                saved.userId(),
                saved.email(),
                saved.displayName(),
                saved.superAdmin()
        );
        jwtTokenService.writeSessionCookie(response, sessionUser);
        response.sendRedirect("/");
    }
}
