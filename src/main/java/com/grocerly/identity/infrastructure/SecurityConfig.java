package com.grocerly.identity.infrastructure;

import com.grocerly.shared.LocalDevFilterHook;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    @Bean
    public SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            JwtTokenService jwtTokenService,
            OAuth2LoginSuccessHandler oAuth2LoginSuccessHandler,
            CookieOAuth2AuthorizationRequestRepository authorizationRequestRepository,
            ObjectProvider<LocalDevFilterHook> localDevFilterProvider
    ) throws Exception {
        http
                .csrf(csrf -> csrf.disable())
                .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(
                                "/",
                                "/index.html",
                                "/login",
                                "/lists",
                                "/lists/**",
                                "/pantry",
                                "/catalog",
                                "/stores",
                                "/stores/**",
                                "/household",
                                "/household/**",
                                "/dev",
                                "/dev/**",
                                "/assets/**",
                                "/icons/**",
                                "/manifest.webmanifest",
                                "/sw.js",
                                "/registerSW.js",
                                "/workbox-*.js",
                                "/favicon.*",
                                "/actuator/health",
                                "/oauth2/**",
                                "/login/oauth2/**",
                                "/api/auth/me",
                                "/api/auth/logout",
                                "/api/dev/**"
                        ).permitAll()
                        .requestMatchers("/api/**").authenticated()
                        .anyRequest().permitAll()
                )
                .exceptionHandling(ex -> ex
                        .defaultAuthenticationEntryPointFor(
                                (req, res, authEx) -> {
                                    res.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                                    res.setContentType(MediaType.APPLICATION_JSON_VALUE);
                                    res.getWriter().write("{\"code\":\"UNAUTHORIZED\",\"message\":\"Authentication required\"}");
                                },
                                req -> req.getRequestURI().startsWith("/api/")
                        )
                )
                .oauth2Login(oauth -> oauth
                        .loginPage("/login")
                        .authorizationEndpoint(ae -> ae.authorizationRequestRepository(authorizationRequestRepository))
                        .successHandler(oAuth2LoginSuccessHandler)
                )
                .addFilterBefore(new JwtCookieAuthFilter(jwtTokenService), UsernamePasswordAuthenticationFilter.class);

        LocalDevFilterHook devFilter = localDevFilterProvider.getIfAvailable();
        if (devFilter != null) {
            http.addFilterBefore(devFilter, JwtCookieAuthFilter.class);
        }

        return http.build();
    }
}
