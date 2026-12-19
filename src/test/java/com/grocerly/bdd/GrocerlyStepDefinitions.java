package com.grocerly.bdd;

import io.cucumber.java.en.And;
import io.cucumber.java.en.Given;
import io.cucumber.java.en.Then;
import io.cucumber.java.en.When;
import tools.jackson.databind.JsonNode;

import java.time.LocalDate;
import java.util.Iterator;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

public class GrocerlyStepDefinitions {

    private final TestContext ctx;

    public GrocerlyStepDefinitions(TestContext ctx) {
        this.ctx = ctx;
    }

    @Given("the emulator is reset and seeded")
    public void resetAndSeed() {
        var reset = ctx.requestAs(null, "POST", "/api/dev/reset", null);
        assertEquals(200, reset.statusCode(), "Reset failed: " + reset.body());
        var seed = ctx.requestAs(null, "POST", "/api/dev/seed", null);
        assertEquals(200, seed.statusCode(), "Seed failed: " + seed.body());
    }

    @Given("I am signed in as {string}")
    public void signedInAs(String userId) {
        ctx.setCurrentUserId(userId);
    }

    @When("an unauthenticated request is sent to GET {string}")
    public void unauthenticatedGet(String path) {
        ctx.requestAs(null, "GET", path, null);
    }

    @When("I send GET {string}")
    public void sendGet(String path) {
        ctx.get(path);
    }

    @When("I send DELETE {string}")
    public void sendDelete(String path) {
        ctx.delete(path);
    }

    @When("I send POST {string}")
    public void sendPostNoBody(String path) {
        ctx.post(path, null);
    }

    @When("I send POST {string} with body:")
    public void sendPostWithBody(String path, String body) {
        ctx.post(path, body);
    }

    @When("I send PUT {string} with body:")
    public void sendPutWithBody(String path, String body) {
        ctx.put(path, body);
    }

    @When("I send PATCH {string} with body:")
    public void sendPatchWithBody(String path, String body) {
        ctx.patch(path, body);
    }

    @When("I tick item {string} on list {string} as purchased {word}")
    public void tickItem(String itemId, String listId, String purchasedStr) {
        boolean purchased = Boolean.parseBoolean(purchasedStr);
        ctx.put(
                "/api/households/hh-home/shopping-lists/" + listId + "/items/" + itemId + "/purchased",
                "{\"isPurchased\":" + purchased + "}"
        );
    }

    @When("I add catalog item {string} with no quantity to saved list {string}")
    public void addItemToSavedList(String itemId, String varName) {
        String listId = ctx.getVar(varName);
        assertNotNull(listId, "Missing saved var: " + varName);
        ctx.post("/api/households/hh-home/shopping-lists/" + listId + "/items",
                "{\"itemId\":\"" + itemId + "\"}");
    }

    @When("I get saved store {string}")
    public void getSavedStore(String varName) {
        ctx.get("/api/stores/" + ctx.getVar(varName));
    }

    @When("I attach saved store {string} to household {string}")
    @When("I try to attach saved store {string} to household {string}")
    public void attachSavedStore(String varName, String householdId) {
        ctx.post("/api/households/" + householdId + "/stores/" + ctx.getVar(varName) + "/attach", null);
    }

    @When("I detach saved store {string} from household {string}")
    public void detachSavedStore(String varName, String householdId) {
        ctx.delete("/api/households/" + householdId + "/stores/" + ctx.getVar(varName) + "/attach");
    }

    @Then("the response status is {int}")
    public void assertStatus(int expected) {
        assertEquals(expected, ctx.getLastStatus(),
                "Unexpected status. Body: " + ctx.getLastBody());
    }

    @And("I save JSON field {string} as {string}")
    public void saveJsonField(String field, String varName) {
        JsonNode node = ctx.getLastJson();
        assertNotNull(node, "Expected JSON response");
        assertTrue(node.has(field), "Missing field " + field + " in " + ctx.getLastBody());
        ctx.putVar(varName, node.get(field).asString());
    }

    @And("the JSON field {string} equals {string}")
    public void assertJsonEquals(String field, String expected) {
        assertNotNull(ctx.getLastJson(), "Expected JSON response");
        assertEquals(expected, ctx.getLastJson().get(field).asString(),
                "Mismatch for field '" + field + "' in " + ctx.getLastBody());
    }

    @And("the JSON field {string} is {int}")
    public void assertJsonInt(String field, int expected) {
        assertNotNull(ctx.getLastJson(), "Expected JSON response");
        assertEquals(expected, ctx.getLastJson().get(field).asInt(),
                "Mismatch for field '" + field + "' in " + ctx.getLastBody());
    }

    @And("the JSON field {string} is true")
    public void assertJsonTrue(String field) {
        assertNotNull(ctx.getLastJson(), "Expected JSON response");
        assertTrue(ctx.getLastJson().get(field).asBoolean(),
                "Expected field '" + field + "' to be true in " + ctx.getLastBody());
    }

    @And("the JSON field {string} is false")
    public void assertJsonFalse(String field) {
        assertNotNull(ctx.getLastJson(), "Expected JSON response");
        assertFalse(ctx.getLastJson().get(field).asBoolean(),
                "Expected field '" + field + "' to be false in " + ctx.getLastBody());
    }

    @And("the JSON field {string} contains a member with email {string}")
    public void assertMembersContainEmail(String field, String email) {
        JsonNode members = ctx.getLastJson().get(field);
        assertNotNull(members, "Missing field " + field);
        boolean found = false;
        for (JsonNode m : members) {
            if (email.equalsIgnoreCase(m.path("email").asString())) {
                found = true;
                break;
            }
        }
        assertTrue(found, "Expected member with email " + email + " in " + members);
    }

    @And("the JSON array contains itemId {string}")
    public void assertArrayContainsItemId(String itemId) {
        assertTrue(findInArray("itemId", itemId) != null,
                "Expected array to contain itemId " + itemId + " in " + ctx.getLastBody());
    }

    @And("the JSON array does not contain itemId {string}")
    public void assertArrayDoesNotContainItemId(String itemId) {
        assertTrue(findInArray("itemId", itemId) == null,
                "Expected array NOT to contain itemId " + itemId + " in " + ctx.getLastBody());
    }

    @And("the JSON array contains itemId {string} with {string} true")
    public void assertArrayItemFieldTrue(String itemId, String field) {
        JsonNode item = findInArray("itemId", itemId);
        assertNotNull(item, "Missing itemId " + itemId);
        assertTrue(item.path(field).asBoolean(), "Expected " + field + " true on " + item);
    }

    @And("the JSON array contains item named {string}")
    public void assertArrayContainsName(String name) {
        assertNotNull(findInArray("name", name),
                "Expected item named '" + name + "' in " + ctx.getLastBody());
    }

    @And("the JSON array contains storeId {string}")
    public void assertArrayContainsStoreId(String storeId) {
        assertNotNull(findInArray("storeId", storeId),
                "Expected storeId '" + storeId + "' in " + ctx.getLastBody());
    }

    @And("pantry item {string} has {string} true")
    public void assertPantryItemTrue(String itemId, String field) {
        JsonNode item = findInArray("itemId", itemId);
        assertNotNull(item, "Missing pantry item " + itemId);
        assertTrue(item.path(field).asBoolean(), "Expected " + field + " true on " + item);
    }

    @And("pantry item {string} has {string} false")
    public void assertPantryItemFalse(String itemId, String field) {
        JsonNode item = findInArray("itemId", itemId);
        assertNotNull(item, "Missing pantry item " + itemId);
        assertFalse(item.path(field).asBoolean(), "Expected " + field + " false on " + item);
    }

    @And("the list contains item {string}")
    public void assertListContainsItem(String itemId) {
        assertTrue(ctx.getLastJson().path("items").has(itemId),
                "Expected list to contain item " + itemId + " in " + ctx.getLastBody());
    }

    @And("the list does not contain item {string}")
    public void assertListDoesNotContainItem(String itemId) {
        assertFalse(ctx.getLastJson().path("items").has(itemId),
                "Expected list NOT to contain item " + itemId + " in " + ctx.getLastBody());
    }

    @And("list item {string} has {string} true")
    public void assertListItemTrue(String itemId, String field) {
        JsonNode item = ctx.getLastJson().path("items").path(itemId);
        assertTrue(item.isObject(), "Missing list item " + itemId);
        assertTrue(item.path(field).asBoolean(), "Expected " + field + " true on " + item);
    }

    @And("list item {string} has {string} false")
    public void assertListItemFalse(String itemId, String field) {
        JsonNode item = ctx.getLastJson().path("items").path(itemId);
        assertTrue(item.isObject(), "Missing list item " + itemId);
        assertFalse(item.path(field).asBoolean(), "Expected " + field + " false on " + item);
    }

    @And("the list name equals {string} followed by today's date")
    public void assertDefaultListName(String householdName) {
        String expected = householdName + " - " + LocalDate.now();
        assertEquals(expected, ctx.getLastJson().path("name").asString());
    }

    @And("the conflict code is {string}")
    public void assertConflictCode(String expected) {
        assertEquals(expected, ctx.getLastJson().path("conflict").path("code").asString(),
                "Unexpected conflict in " + ctx.getLastBody());
    }

    @And("the conflict message is {string}")
    public void assertConflictMessage(String expected) {
        assertEquals(expected, ctx.getLastJson().path("conflict").path("message").asString(),
                "Unexpected conflict message in " + ctx.getLastBody());
    }

    @And("all items in the response list are unticked")
    public void assertAllItemsUnticked() {
        JsonNode items = ctx.getLastJson().path("items");
        assertTrue(items.size() > 0, "Expected non-empty cloned list");
        for (JsonNode item : items) {
            assertFalse(item.path("isPurchased").asBoolean(), "Expected unticked item: " + item);
        }
    }

    @And("target store {string} maps category {string} to aisle {string} excluded {word}")
    public void assertStoreAisle(String storeId, String category, String aisleLabel, String excludedStr) {
        JsonNode store = ctx.getLastJson().path("targetStore");
        assertEquals(storeId, store.path("storeId").asString());
        JsonNode entry = store.path("aisleDirectory").path(category);
        assertTrue(entry.isObject(), "Missing aisle mapping for " + category);
        assertEquals(aisleLabel, entry.path("aisleLabel").asString());
        assertEquals(Boolean.parseBoolean(excludedStr), entry.path("excluded").asBoolean());
    }

    @And("target store {string} marks category {string} as excluded true")
    public void assertStoreExcluded(String storeId, String category) {
        JsonNode store = ctx.getLastJson().path("targetStore");
        assertEquals(storeId, store.path("storeId").asString());
        JsonNode entry = store.path("aisleDirectory").path(category);
        assertTrue(entry.isObject(), "Missing explicit exclusion for " + category);
        assertTrue(entry.path("excluded").asBoolean(), "Expected excluded=true for " + category);
    }

    @And("target store {string} leaves category {string} unmapped")
    public void assertStoreUnmapped(String storeId, String category) {
        JsonNode store = ctx.getLastJson().path("targetStore");
        assertEquals(storeId, store.path("storeId").asString());
        assertFalse(store.path("aisleDirectory").has(category),
                "Expected category '" + category + "' to be unmapped (absent) in " + store);
    }

    private JsonNode findInArray(String field, String value) {
        JsonNode arr = ctx.getLastJson();
        if (arr == null || !arr.isArray()) {
            return null;
        }
        for (JsonNode item : arr) {
            if (value.equals(item.path(field).asString())) {
                return item;
            }
        }
        return null;
    }
}
