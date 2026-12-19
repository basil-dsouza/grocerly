package com.grocerly.identity.infrastructure;

import com.grocerly.identity.CurrentUserProvider;
import com.grocerly.shared.AuthenticatedUser;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final CurrentUserProvider currentUserProvider;
    private final JwtTokenService jwtTokenService;

    public AuthController(CurrentUserProvider currentUserProvider, JwtTokenService jwtTokenService) {
        this.currentUserProvider = currentUserProvider;
        this.jwtTokenService = jwtTokenService;
    }

    @GetMapping("/me")
    public ResponseEntity<AuthenticatedUser> me() {
        return currentUserProvider.getCurrentUserOptional()
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.status(401).build());
    }

    @PostMapping("/logout")
    public Map<String, Boolean> logout(HttpServletResponse response) {
        jwtTokenService.clearSessionCookie(response);
        return Map.of("ok", true);
    }
}
