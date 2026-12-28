package com.dort.backend;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.List;
import java.util.UUID;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

@Component
class RequestJournal extends OncePerRequestFilter {
    private static final Logger LOG = LoggerFactory.getLogger(RequestJournal.class);
    private final ArrayDeque<List<Object>> requests = new ArrayDeque<>();

    synchronized List<List<Object>> rows() { return List.copyOf(requests); }

    private synchronized void add(List<Object> row) {
        requests.addFirst(row);
        if (requests.size() > 100) requests.removeLast();
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws IOException, ServletException {
        String requestId = UUID.randomUUID().toString();
        response.setHeader("X-Request-Id", requestId);
        response.setHeader("X-Content-Type-Options", "nosniff");
        String path = request.getRequestURI();
        if (path.startsWith("/_local/") || path.equals("/_local")) {
            String host = request.getHeader("Host");
            String site = request.getHeader("Sec-Fetch-Site");
            if (!"127.0.0.1".equals(request.getRemoteAddr())
                    || host == null || !host.matches("(127\\.0\\.0\\.1|localhost)(:[0-9]{1,5})?")
                    || (site != null && !"none".equals(site) && !"same-origin".equals(site))) {
                response.sendError(403);
                return;
            }
            response.setHeader("Cache-Control", "no-store");
            response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
            response.setHeader("Content-Security-Policy",
                    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'");
        }
        if (path.startsWith("/api/") && request.getContentType() != null
                && request.getContentType().startsWith("application/json") && request.getContentLengthLong() > 262_144) {
            response.setStatus(413);
            response.setContentType("application/json");
            response.getWriter().write("{\"success\":false,\"message\":\"Request body is too large.\"}");
            return;
        }
        long start = System.nanoTime();
        try {
            chain.doFilter(request, response);
        } finally {
            if (path.startsWith("/api/")) {
                Object pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
                String route = pattern == null ? "unmatched" : pattern.toString();
                long elapsed = (System.nanoTime() - start) / 1_000_000;
                add(List.of(Instant.now().toString(), request.getMethod(), route, response.getStatus(), elapsed, requestId));
                LOG.info("requestId={} method={} route={} status={} durationMs={}",
                        requestId, request.getMethod(), route, response.getStatus(), elapsed);
            }
        }
    }
}
