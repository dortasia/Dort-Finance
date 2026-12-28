package com.dort.backend;

import static com.dort.backend.Records.Table.FILES;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Map;
import java.util.UUID;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/hrms/files")
class FileApi {
    private static final Map<String, String> MIME = Map.of("png", "image/png", "jpg", "image/jpeg", "webp", "image/webp");
    private final Records db;
    private final Auth auth;
    private final Path uploads;

    FileApi(Records db, Auth auth, Path uploads) {
        this.db = db;
        this.auth = auth;
        this.uploads = uploads;
    }

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    Map<String, Object> upload(@RequestHeader(name = "Authorization", required = false) String authorization,
                               @RequestParam("file") MultipartFile file) throws IOException {
        auth.identity(authorization);
        if (file.isEmpty()) throw Auth.bad("No file uploaded.");
        String extension;
        try (var stream = file.getInputStream()) {
            String header = HexFormat.of().formatHex(stream.readNBytes(12));
            if (header.startsWith("89504e470d0a1a0a")) extension = "png";
            else if (header.startsWith("ffd8ff")) extension = "jpg";
            else if (header.matches("52494646[0-9a-f]{8}57454250")) extension = "webp";
            else throw Auth.error(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Upload a PNG, JPEG, or WebP image.");
        }
        String id = UUID.randomUUID().toString();
        String filename = id + "." + extension;
        Files.createDirectories(uploads);
        Path target = uploads.resolve(filename);
        try {
            file.transferTo(target);
            db.put(FILES, id, db.object().put("id", id).put("filename", filename)
                    .put("mime", MIME.get(extension)).put("createdAt", Instant.now().toString()));
        } catch (IOException | RuntimeException error) {
            try {
                Files.deleteIfExists(target);
            } catch (IOException cleanup) {
                error.addSuppressed(cleanup);
            }
            throw error;
        }
        return Map.of("success", true, "url", "/api/v1/hrms/files/public/" + id);
    }

    @GetMapping("/public/{id}")
    ResponseEntity<Resource> file(@PathVariable String id) {
        if (!id.matches("[a-f0-9-]{36}")) return ResponseEntity.notFound().build();
        String filename = db.get(FILES, id).map(row -> row.path("filename").asText()).orElse("");
        if (!filename.matches(id + "\\.(png|jpg|webp)")) return ResponseEntity.notFound().build();
        Path candidate = uploads.resolve(filename);
        if (!Files.isRegularFile(candidate)) return ResponseEntity.notFound().build();
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(MIME.get(filename.substring(filename.lastIndexOf('.') + 1))))
                .cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePublic()).body(new FileSystemResource(candidate));
    }
}
