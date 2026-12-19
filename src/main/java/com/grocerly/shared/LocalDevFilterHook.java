package com.grocerly.shared;

import jakarta.servlet.Filter;

/**
 * Marker interface allowing the {@code localdev} module (active only under {@code @Profile("local")})
 * to contribute a servlet authentication filter without {@code identity} importing {@code localdev}.
 */
public interface LocalDevFilterHook extends Filter {
}
