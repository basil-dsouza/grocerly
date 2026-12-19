package com.grocerly.localdev;

import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.Firestore;
import com.grocerly.shared.AuthenticatedUser;
import com.grocerly.shared.FirestoreFuture;
import com.grocerly.shared.LocalDevFilterHook;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Profile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

@Component
@Profile("local")
public class LocalDevAuthFilter extends OncePerRequestFilter implements LocalDevFilterHook {

    public static final String DEV_USER_HEADER = "X-Dev-User-Id";
    public static final String DEV_USER_COOKIE = "GROCERLY_DEV_USER";

    private final Firestore firestore;

    public LocalDevAuthFilter(Firestore firestore) {
        this.firestore = firestore;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        if (SecurityContextHolder.getContext().getAuthentication() == null) {
            String userId = resolveDevUserId(request);
            if (userId != null && !userId.isBlank()) {
                DocumentSnapshot snap = FirestoreFuture.await(
                        firestore.collection("users").document(userId.trim()).get()
                );
                if (snap.exists()) {
                    boolean superAdmin = Boolean.TRUE.equals(snap.getBoolean("isSuperAdmin"));
                    AuthenticatedUser user = new AuthenticatedUser(
                            snap.getId(),
                            snap.getString("email") != null ? snap.getString("email") : "",
                            snap.getString("displayName") != null ? snap.getString("displayName") : snap.getId(),
                            superAdmin
                    );
                    var authorities = superAdmin
                            ? List.of(new SimpleGrantedAuthority("ROLE_USER"), new SimpleGrantedAuthority("ROLE_SUPER_ADMIN"))
                            : List.of(new SimpleGrantedAuthority("ROLE_USER"));
                    var auth = new UsernamePasswordAuthenticationToken(user, null, authorities);
                    SecurityContextHolder.getContext().setAuthentication(auth);
                }
            }
        }
        filterChain.doFilter(request, response);
    }

    private String resolveDevUserId(HttpServletRequest request) {
        String header = request.getHeader(DEV_USER_HEADER);
        if (header != null && !header.isBlank()) {
            return header.trim();
        }
        Cookie[] cookies = request.getCookies();
        if (cookies != null) {
            for (Cookie cookie : cookies) {
                if (DEV_USER_COOKIE.equals(cookie.getName()) && cookie.getValue() != null && !cookie.getValue().isBlank()) {
                    return cookie.getValue().trim();
                }
            }
        }
        return null;
    }
}
