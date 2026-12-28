package com.dort.backend;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import javax.sql.DataSource;
import com.zaxxer.hikari.HikariDataSource;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.core.env.Environment;

@SpringBootApplication
public class Application {
    public static void main(String[] args) {
        SpringApplication.run(Application.class, args);
    }

    @Bean(destroyMethod = "close")
    HikariDataSource dataSource(Environment environment) {
        if ("production".equalsIgnoreCase(environment.getProperty("NODE_ENV"))
                || environment.matchesProfiles("production", "prod")
                || !"127.0.0.1".equals(environment.getProperty("server.address"))) {
            throw new IllegalStateException("This build supports loopback development only.");
        }
        URI uri = URI.create(environment.getRequiredProperty("DATABASE_URL"));
        if (!"postgresql".equals(uri.getScheme()) && !"postgres".equals(uri.getScheme())) {
            throw new IllegalArgumentException("DATABASE_URL must use PostgreSQL.");
        }
        String[] credentials = uri.getRawUserInfo() == null ? new String[0] : uri.getRawUserInfo().split(":", 2);
        if (credentials.length != 2 || uri.getHost() == null || uri.getPath().length() < 2) {
            throw new IllegalArgumentException("DATABASE_URL needs a host, database, username and password.");
        }
        String endpoint = uri.getRawAuthority().substring(uri.getRawAuthority().lastIndexOf('@') + 1);
        HikariDataSource pool = new HikariDataSource();
        String options = uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery();
        pool.setJdbcUrl("jdbc:postgresql://" + endpoint + uri.getRawPath() + options);
        pool.setUsername(decode(credentials[0]));
        pool.setPassword(decode(credentials[1]));
        pool.setMaximumPoolSize(8);
        pool.setConnectionTimeout(5_000);
        return pool;
    }

    @Bean
    Path uploadDirectory(Environment environment) {
        return Path.of(environment.getProperty("DATA_DIR", "data"), "uploads").toAbsolutePath().normalize();
    }

    private static String decode(String value) {
        return URLDecoder.decode(value.replace("+", "%2B"), StandardCharsets.UTF_8);
    }
}
