package com.grocerly.identity.infrastructure;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jose.crypto.MACVerifier;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseCookie;
import org.springframework.security.oauth2.client.web.AuthorizationRequestRepository;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.text.ParseException;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Stateless cookie-backed {@link AuthorizationRequestRepository} so Google OAuth2 login
 * works reliably with {@code SessionCreationPolicy.STATELESS} and App Engine scale-to-zero.
 */
@Component
public class CookieOAuth2AuthorizationRequestRepository
        implements AuthorizationRequestRepository<OAuth2AuthorizationRequest> {

    private static final String COOKIE_NAME = "GROCERLY_OAUTH2_REQ";
    private static final Duration COOKIE_TTL = Duration.ofMinutes(5);

    private final byte[] secretBytes;
    private final boolean cookieSecure;

    public CookieOAuth2AuthorizationRequestRepository(
            @Value("${grocerly.jwt.secret}") String secret,
            @Value("${grocerly.jwt.cookie-secure:true}") boolean cookieSecure
    ) {
        byte[] raw = secret.getBytes(StandardCharsets.UTF_8);
        if (raw.length < 32) {
            byte[] padded = new byte[32];
            System.arraycopy(raw, 0, padded, 0, raw.length);
            this.secretBytes = padded;
        } else {
            this.secretBytes = raw;
        }
        this.cookieSecure = cookieSecure;
    }

    @Override
    public OAuth2AuthorizationRequest loadAuthorizationRequest(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie cookie : cookies) {
            if (COOKIE_NAME.equals(cookie.getName())) {
                return parseCookie(cookie.getValue());
            }
        }
        return null;
    }

    @Override
    public void saveAuthorizationRequest(
            OAuth2AuthorizationRequest authorizationRequest,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        if (authorizationRequest == null) {
            clearCookie(response);
            return;
        }
        String token = signRequest(authorizationRequest);
        ResponseCookie cookie = ResponseCookie.from(COOKIE_NAME, token)
                .httpOnly(true)
                .secure(cookieSecure)
                .path("/")
                .sameSite("Lax")
                .maxAge(COOKIE_TTL)
                .build();
        response.addHeader("Set-Cookie", cookie.toString());
    }

    @Override
    public OAuth2AuthorizationRequest removeAuthorizationRequest(
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        OAuth2AuthorizationRequest authRequest = loadAuthorizationRequest(request);
        clearCookie(response);
        return authRequest;
    }

    private void clearCookie(HttpServletResponse response) {
        ResponseCookie cookie = ResponseCookie.from(COOKIE_NAME, "")
                .httpOnly(true)
                .secure(cookieSecure)
                .path("/")
                .sameSite("Lax")
                .maxAge(0)
                .build();
        response.addHeader("Set-Cookie", cookie.toString());
    }

    private String signRequest(OAuth2AuthorizationRequest req) {
        Instant now = Instant.now();
        JWTClaimsSet claims = new JWTClaimsSet.Builder()
                .issueTime(Date.from(now))
                .expirationTime(Date.from(now.plus(COOKIE_TTL)))
                .claim("authorizationUri", req.getAuthorizationUri())
                .claim("clientId", req.getClientId())
                .claim("redirectUri", req.getRedirectUri())
                .claim("scopes", req.getScopes() != null ? List.copyOf(req.getScopes()) : List.of())
                .claim("state", req.getState())
                .claim("additionalParameters", toStringMap(req.getAdditionalParameters()))
                .claim("attributes", toStringMap(req.getAttributes()))
                .build();
        try {
            SignedJWT jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), claims);
            jwt.sign(new MACSigner(secretBytes));
            return jwt.serialize();
        } catch (JOSEException e) {
            throw new IllegalStateException("Failed to sign OAuth2 authorization request cookie", e);
        }
    }

    private OAuth2AuthorizationRequest parseCookie(String token) {
        if (token == null || token.isBlank()) {
            return null;
        }
        try {
            SignedJWT jwt = SignedJWT.parse(token);
            if (!jwt.verify(new MACVerifier(secretBytes))) {
                return null;
            }
            JWTClaimsSet claims = jwt.getJWTClaimsSet();
            Date exp = claims.getExpirationTime();
            if (exp == null || exp.toInstant().isBefore(Instant.now())) {
                return null;
            }
            List<String> scopeList = claims.getStringListClaim("scopes");
            Set<String> scopes = scopeList != null ? new LinkedHashSet<>(scopeList) : Set.of();

            OAuth2AuthorizationRequest.Builder builder = OAuth2AuthorizationRequest.authorizationCode()
                    .authorizationUri(claims.getStringClaim("authorizationUri"))
                    .clientId(claims.getStringClaim("clientId"))
                    .redirectUri(claims.getStringClaim("redirectUri"))
                    .scopes(scopes)
                    .state(claims.getStringClaim("state"));

            Map<String, Object> additionalParams = claims.getJSONObjectClaim("additionalParameters");
            if (additionalParams != null && !additionalParams.isEmpty()) {
                builder.additionalParameters(additionalParams);
            }
            Map<String, Object> attrs = claims.getJSONObjectClaim("attributes");
            if (attrs != null && !attrs.isEmpty()) {
                builder.attributes(map -> map.putAll(attrs));
            }
            return builder.build();
        } catch (ParseException | JOSEException e) {
            return null;
        }
    }

    private Map<String, String> toStringMap(Map<String, Object> source) {
        Map<String, String> result = new LinkedHashMap<>();
        if (source != null) {
            source.forEach((k, v) -> {
                if (v instanceof String s) {
                    result.put(k, s);
                }
            });
        }
        return result;
    }
}
