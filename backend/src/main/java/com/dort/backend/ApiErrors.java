package com.dort.backend;

import java.util.Map;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

@RestControllerAdvice
class ApiErrors {
    @ExceptionHandler(Exception.class)
    ResponseEntity<Map<String, Object>> handle(Exception error, HttpServletResponse response) {
        String id = response.getHeader("X-Request-Id");
        if (id == null) id = "";
        int status = error instanceof ErrorResponse known ? known.getStatusCode().value()
                : error instanceof DataAccessException ? 503 : 500;
        String message = switch (status) {
            case 400 -> "Invalid request.";
            case 404 -> "Route not found.";
            case 413 -> "Request body is too large.";
            case 415 -> "Unsupported request format.";
            case 503 -> "Database unavailable.";
            default -> status >= 500 ? "Internal server error." : "Request failed.";
        };
        if (error instanceof ResponseStatusException known && status < 500 && known.getReason() != null) message = known.getReason();
        if (status >= 500) LoggerFactory.getLogger(ApiErrors.class).error("requestId={} status={} error={}", id, status, error.getClass().getSimpleName());
        return ResponseEntity.status(status).body(Map.of("success", false, "message", message, "requestId", id));
    }
}
