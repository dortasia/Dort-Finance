package com.dort.backend;

import java.util.List;
import java.util.Optional;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class Records {
    enum Table {
        USERS, SESSIONS, REFRESH_TOKENS, ONBOARDING, SECURITY_LOGS, FILES;

        String sql() { return "companies." + name().toLowerCase(java.util.Locale.ROOT); }
    }

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;

    Records(JdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    ObjectNode object() { return json.createObjectNode(); }

    Optional<ObjectNode> get(Table table, String id) {
        return find(table, "id = ?", id);
    }

    Optional<ObjectNode> lock(Table table, String id) {
        return find(table, "id = ? for update", id);
    }

    Optional<ObjectNode> userByEmail(String email) {
        return find(Table.USERS, "lower(data->>'email') = ?", email);
    }

    private Optional<ObjectNode> find(Table table, String condition, String value) {
        return jdbc.query("select data from " + table.sql() + " where " + condition,
                (row, index) -> parse(row.getString(1)), value).stream().findFirst();
    }

    List<ObjectNode> rows(Table table) {
        return jdbc.query("select data from " + table.sql() + " order by id desc limit 100",
                (row, index) -> parse(row.getString(1)));
    }

    List<ObjectNode> securityLogs(String userId, int limit) {
        return jdbc.query("""
                select data from companies.security_logs where data->>'userId' = ?
                order by data->>'created_at' desc, id desc limit ?
                """, (row, index) -> parse(row.getString(1)), userId, limit);
    }

    long count(Table table) {
        return jdbc.queryForObject("select count(*) from " + table.sql(), Long.class);
    }

    void put(Table table, String id, ObjectNode data) {
        jdbc.update("insert into " + table.sql() + " (id,data) values (?,?::jsonb) "
                + "on conflict(id) do update set data=excluded.data", id, data.toString());
    }

    boolean insert(Table table, String id, ObjectNode data) {
        return jdbc.update("insert into " + table.sql() + " (id,data) values (?,?::jsonb) "
                + "on conflict do nothing", id, data.toString()) == 1;
    }

    void delete(Table table, String id) {
        jdbc.update("delete from " + table.sql() + " where id=?", id);
    }

    void deleteSessionTokens(String sessionId) {
        jdbc.update("delete from companies.refresh_tokens where data->>'sessionId' = ?", sessionId);
    }

    String tokenSecret(String fallback) {
        jdbc.update("insert into companies.settings values ('token_secret', ?) on conflict do nothing", fallback);
        return jdbc.queryForObject("select value from companies.settings where key='token_secret'", String.class);
    }

    boolean ready() {
        try {
            return jdbc.queryForObject("select 1", Integer.class) == 1;
        } catch (org.springframework.dao.DataAccessException error) {
            return false;
        }
    }

    private ObjectNode parse(String value) {
        try {
            return (ObjectNode) json.readTree(value);
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("Invalid database JSON", error);
        }
    }
}
