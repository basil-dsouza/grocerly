package com.grocerly.bdd;

import io.cucumber.spring.ScenarioScope;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.HashMap;
import java.util.Map;

@Component
@ScenarioScope
public class TestContext {

    @LocalServerPort
    private int port;

    private final HttpClient httpClient = HttpClient.newHttpClient();
    private final ObjectMapper objectMapper = new ObjectMapper();

    private String currentUserId;
    private HttpResponse<String> lastResponse;
    private JsonNode lastJson;
    private final Map<String, String> vars = new HashMap<>();

    public void setCurrentUserId(String userId) {
        this.currentUserId = userId;
    }

    public String getCurrentUserId() {
        return currentUserId;
    }

    public HttpResponse<String> getLastResponse() {
        return lastResponse;
    }

    public int getLastStatus() {
        return lastResponse.statusCode();
    }

    public JsonNode getLastJson() {
        return lastJson;
    }

    public String getLastBody() {
        return lastResponse.body();
    }

    public void putVar(String key, String value) {
        vars.put(key, value);
    }

    public String getVar(String key) {
        return vars.get(key);
    }

    public ObjectMapper mapper() {
        return objectMapper;
    }

    public HttpResponse<String> request(String method, String path, String jsonBody) {
        return requestAs(this.currentUserId, method, path, jsonBody);
    }

    public HttpResponse<String> requestAs(String userId, String method, String path, String jsonBody) {
        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create("http://127.0.0.1:" + port + path));

        if (userId != null && !userId.isBlank()) {
            builder.header("X-Dev-User-Id", userId);
        }
        if (jsonBody != null) {
            builder.header("Content-Type", "application/json");
            builder.method(method, HttpRequest.BodyPublishers.ofString(jsonBody));
        } else {
            builder.method(method, HttpRequest.BodyPublishers.noBody());
        }

        try {
            HttpResponse<String> resp = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString());
            this.lastResponse = resp;
            String body = resp.body();
            if (body != null && !body.isBlank() && (body.trim().startsWith("{") || body.trim().startsWith("["))) {
                this.lastJson = objectMapper.readTree(body);
            } else {
                this.lastJson = null;
            }
            return resp;
        } catch (IOException e) {
            throw new IllegalStateException("HTTP request failed: " + method + " " + path, e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("HTTP request interrupted: " + method + " " + path, e);
        }
    }

    public HttpResponse<String> get(String path) {
        return request("GET", path, null);
    }

    public HttpResponse<String> post(String path, String jsonBody) {
        return request("POST", path, jsonBody);
    }

    public HttpResponse<String> put(String path, String jsonBody) {
        return request("PUT", path, jsonBody);
    }

    public HttpResponse<String> patch(String path, String jsonBody) {
        return request("PATCH", path, jsonBody);
    }

    public HttpResponse<String> delete(String path) {
        return request("DELETE", path, null);
    }
}
