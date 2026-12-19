package com.grocerly.shared;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * Forwards client-side React Router routes (e.g., /households/..., /pantry, /stores)
 * to the bundled SPA index.html.
 */
@Controller
public class SpaForwardController {

    @GetMapping({
            "/lists",
            "/lists/**",
            "/pantry",
            "/catalog",
            "/stores",
            "/stores/**",
            "/household",
            "/household/**",
            "/login",
            "/dev",
            "/dev/**"
    })
    public String forwardToIndex() {
        return "forward:/index.html";
    }
}
