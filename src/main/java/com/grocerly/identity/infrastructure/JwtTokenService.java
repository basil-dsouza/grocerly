package com.grocerly.identity.infrastructure;

import com.grocerly.shared.AuthenticatedUser;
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
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.text.ParseException;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.Optional;

@Service
public class JwtTokenService {

    private final byte[] secretBytes;
    private final String cookieName;
    private final boolean cookieSecure;
    private final Duration expiration;

    public JwtTokenService(
            @Value("${grocerly.jwt.secret}") String secret,
            @Value("${grocerly.jwt.cookie-name:GROCERLY_SESSION}") String cookieName,
            @Value("${grocerly.jwt.cookie-secure:true}") boolean cookieSecure,
            @Value("${grocerly.jwt.expiration-days:30}") long expirationDays
    ) {
        byte[] raw = secret.getBytes(StandardCharsets.UTF_8);
        if (raw.length < 32) {
            byte[] padded = new byte[32];
            System.arraycopy(raw, 0, padded, 0, raw.length);
            this.secretBytes = padded;
        } else {
            this.secretBytes = raw;
        }
        this.cookieName = cookieName;
        this.cookieSecure = cookieSecure;
        this.expiration = Duration.ofDays(expirationDays);
    }

    public String issueToken(AuthenticatedUser user) {
        Instant now = Instant.now();
        JWTClaimsSet claims = new JWTClaimsSet.Builder()
                .subject(user.userId())
                .claim("email", user.email())
                .claim("name", user.displayName())
                .claim("sa", user.superAdmin())
                .issueTime(Date.from(now))
                .expirationTime(Date.from(now.plus(expiration)))
                .build();
        try {
            SignedJWT jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), claims);
            jwt.sign(new MACSigner(secretBytes));
            return jwt.serialize();
        } catch (JOSEException e) {
            throw new IllegalStateException("Failed to sign session JWT", e);
        }
    }

    public Optional<AuthenticatedUser> parseToken(String token) {
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }
        try {
            SignedJWT jwt = SignedJWT.parse(token);
            if (!jwt.verify(new MACVerifier(secretBytes))) {
                return Optional.empty();
            }
            JWTClaimsSet claims = jwt.getJWTClaimsSet();
            Date exp = claims.getExpirationTime();
            if (exp == null || exp.toInstant().isBefore(Instant.now())) {
                return Optional.empty();
            }
            return Optional.of(new AuthenticatedUser(
                    claims.getSubject(),
                    claims.getStringClaim("email"),
                    claims.getStringClaim("name"),
                    Boolean.TRUE.equals(claims.getBooleanClaim("sa"))
            ));
        } catch (ParseException | JOSEException e) {
            return Optional.empty();
        }
    }

    public Optional<String> extractCookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return Optional.empty();
        }
        for (Cookie cookie : cookies) {
            if (cookieName.equals(cookie.getName())) {
                return Optional.ofNullable(cookie.getValue());
            }
        }
        return Optional.empty();
    }

    public void writeSessionCookie(HttpServletResponse response, AuthenticatedUser user) {
        String token = issueToken(user);
        ResponseCookie cookie = ResponseCookie.from(cookieName, token)
                .httpOnly(true)
                .secure(cookieSecure)
                .path("/")
                .sameSite("Lax")
                .maxAge(expiration)
                .build();
        response.addHeader("Set-Cookie", cookie.toString());
    }

    public void clearSessionCookie(HttpServletResponse response) {
        ResponseCookie cookie = ResponseCookie.from(cookieName, "")
                .httpOnly(true)
                .secure(cookieSecure)
                .path("/")
                .sameSite("Lax")
                .maxAge(0)
                .build();
        response.addHeader("Set-Cookie", cookie.toString());
    }
}
