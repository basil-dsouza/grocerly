package com.grocerly.localdev;

import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.FieldPath;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.QuerySnapshot;
import com.grocerly.shared.FirestoreFuture;
import com.grocerly.shared.HouseholdRole;
import com.grocerly.shared.ResourceNotFoundException;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/dev")
@Profile("local")
public class LocalDevController {

    private final Firestore firestore;
    private final String projectId;
    private final String emulatorHost;
    private final HttpClient httpClient = HttpClient.newHttpClient();

    public LocalDevController(
            Firestore firestore,
            @Value("${grocerly.firestore.project-id:grocerly-local}") String projectId,
            @Value("${grocerly.firestore.emulator-host:127.0.0.1:8085}") String emulatorHost
    ) {
        this.firestore = firestore;
        this.projectId = projectId;
        this.emulatorHost = emulatorHost;
    }

    public record SwitchPersonaRequest(
            String userId,
            String householdId,
            HouseholdRole role,
            Boolean superAdmin
    ) {
    }

    public record SeedResult(
            String householdId,
            int users,
            int categories,
            int catalogItems,
            int pantryStaples,
            int flaggedStaples,
            int stores,
            String activeListId,
            String archivedListId
    ) {
    }

    public record PersonasResponse(
            List<Map<String, Object>> users,
            List<Map<String, Object>> households
    ) {
    }

    @PostMapping("/seed")
    public SeedResult seed() {
        Instant now = Instant.now();
        String householdId = "hh-home";

        // 1. Users
        saveUser("usr-alice", "google-alice", "alice@grocerly.local", "Alice Admin", false,
                Map.of(householdId, HouseholdRole.ADMIN.name()));
        saveUser("usr-bob", "google-bob", "bob@grocerly.local", "Bob Manager", false,
                Map.of(householdId, HouseholdRole.MANAGER.name()));
        saveUser("usr-charlie", "google-charlie", "charlie@grocerly.local", "Charlie Shopper", false,
                Map.of(householdId, HouseholdRole.SHOPPER.name()));
        saveUser("usr-sam", "google-sam", "sam@grocerly.local", "Sam SuperAdmin", true,
                Map.of(householdId, HouseholdRole.ADMIN.name()));

        // 2. Household
        Map<String, Object> members = new LinkedHashMap<>();
        members.put("usr-alice", memberMap("alice@grocerly.local", "Alice Admin", HouseholdRole.ADMIN));
        members.put("usr-bob", memberMap("bob@grocerly.local", "Bob Manager", HouseholdRole.MANAGER));
        members.put("usr-charlie", memberMap("charlie@grocerly.local", "Charlie Shopper", HouseholdRole.SHOPPER));
        members.put("usr-sam", memberMap("sam@grocerly.local", "Sam SuperAdmin", HouseholdRole.ADMIN));

        Map<String, Object> hhDoc = new HashMap<>();
        hhDoc.put("name", "Home");
        hhDoc.put("createdBy", "usr-alice");
        hhDoc.put("createdAt", now.toString());
        hhDoc.put("members", members);
        hhDoc.put("attachedStoreIds", List.of("store-freshmart", "store-corner-organic"));
        FirestoreFuture.await(firestore.collection("households").document(householdId).set(hhDoc));

        // 3. Categories (8)
        Map<String, String> categories = new LinkedHashMap<>();
        categories.put("cat-produce", "Produce");
        categories.put("cat-dairy", "Dairy");
        categories.put("cat-bakery", "Bakery");
        categories.put("cat-pantry", "Pantry");
        categories.put("cat-frozen", "Frozen");
        categories.put("cat-beverages", "Beverages");
        categories.put("cat-household", "Household");
        categories.put("cat-butcher", "Butcher");

        DocumentReference hhRef = firestore.collection("households").document(householdId);
        categories.forEach((catId, catName) ->
                FirestoreFuture.await(hhRef.collection("categories").document(catId).set(Map.of("name", catName)))
        );

        // 4. Catalog items (15)
        List<SeedItem> items = List.of(
                new SeedItem("itm-bananas", "Bananas", "cat-produce", "Produce", "Slightly green bunch"),
                new SeedItem("itm-apples", "Honeycrisp Apples", "cat-produce", "Produce", ""),
                new SeedItem("itm-tomatoes", "Cherry Tomatoes", "cat-produce", "Produce", ""),
                new SeedItem("itm-milk", "Full Cream Milk", "cat-dairy", "Dairy", "2L bottle"),
                new SeedItem("itm-eggs", "Free Range Eggs", "cat-dairy", "Dairy", "Dozen"),
                new SeedItem("itm-cheddar", "Aged Cheddar", "cat-dairy", "Dairy", ""),
                new SeedItem("itm-yogurt", "Greek Yogurt", "cat-dairy", "Dairy", "Plain unsweetened"),
                new SeedItem("itm-sourdough", "Sourdough Bread", "cat-bakery", "Bakery", "Sliced"),
                new SeedItem("itm-olive-oil", "Extra Virgin Olive Oil", "cat-pantry", "Pantry", ""),
                new SeedItem("itm-pasta", "Spaghetti Pasta", "cat-pantry", "Pantry", "500g"),
                new SeedItem("itm-coffee", "Coffee Beans", "cat-beverages", "Beverages", "Medium roast"),
                new SeedItem("itm-oj", "Orange Juice", "cat-beverages", "Beverages", "No pulp"),
                new SeedItem("itm-peas", "Frozen Peas", "cat-frozen", "Frozen", ""),
                new SeedItem("itm-dish-soap", "Dish Soap", "cat-household", "Household", "Citrus"),
                new SeedItem("itm-lamb-chops", "Lamb Chops", "cat-butcher", "Butcher", "Trimmed")
        );

        for (SeedItem item : items) {
            Map<String, Object> doc = new HashMap<>();
            doc.put("name", item.name());
            doc.put("categoryId", item.categoryId());
            doc.put("categoryName", item.categoryName());
            doc.put("defaultNotes", item.defaultNotes());
            doc.put("isDeleted", false);
            doc.put("createdAt", now.toString());
            FirestoreFuture.await(hhRef.collection("catalog").document(item.itemId()).set(doc));
        }

        // 5. Pantry staples (8 staples, 3 flagged for purchase)
        savePantry(hhRef, "itm-milk", true, "Running low", now);
        savePantry(hhRef, "itm-eggs", true, "Need a dozen", now);
        savePantry(hhRef, "itm-coffee", true, "Almost out", now);
        savePantry(hhRef, "itm-olive-oil", false, "Half bottle left", now);
        savePantry(hhRef, "itm-pasta", false, "", now);
        savePantry(hhRef, "itm-sourdough", false, "", now);
        savePantry(hhRef, "itm-dish-soap", false, "", now);
        savePantry(hhRef, "itm-peas", false, "", now);

        // 6. Stores (3)
        Map<String, Object> freshMartAisles = new LinkedHashMap<>();
        freshMartAisles.put("Produce", aisleMap("Aisle 1", 10, false));
        freshMartAisles.put("Bakery", aisleMap("Aisle 2", 20, false));
        freshMartAisles.put("Dairy", aisleMap("Aisle 4", 40, false));
        freshMartAisles.put("Pantry", aisleMap("Aisle 6", 60, false));
        freshMartAisles.put("Butcher", aisleMap("", 999, true)); // Explicit exclusion
        // Frozen, Beverages, Household intentionally omitted (unmapped)
        saveStore("store-freshmart", "FreshMart Superstore", "usr-alice", null, true, freshMartAisles);

        Map<String, Object> cornerAisles = new LinkedHashMap<>();
        cornerAisles.put("Produce", aisleMap("Front", 10, false));
        cornerAisles.put("Dairy", aisleMap("Back Wall", 20, false));
        cornerAisles.put("Bakery", aisleMap("Counter", 30, false));
        saveStore("store-corner-organic", "Corner Organic Grocer", "usr-alice", householdId, false, cornerAisles);

        Map<String, Object> megaMartAisles = new LinkedHashMap<>();
        megaMartAisles.put("Pantry", aisleMap("Row A", 10, false));
        megaMartAisles.put("Beverages", aisleMap("Row B", 20, false));
        megaMartAisles.put("Frozen", aisleMap("Row C", 30, false));
        megaMartAisles.put("Household", aisleMap("Row D", 40, false));
        saveStore("store-megamart", "MegaMart Warehouse", "usr-sam", null, true, megaMartAisles);

        // 7. Active shopping list (mapped + unmapped + excluded, includes Bananas & Lamb Chops)
        Map<String, Object> activeItems = new LinkedHashMap<>();
        activeItems.put("itm-bananas", listItemMap("Bananas", "cat-produce", "Produce", "1 bunch", "Slightly green", false, null, now));
        activeItems.put("itm-milk", listItemMap("Full Cream Milk", "cat-dairy", "Dairy", "2L", "", false, null, now));
        activeItems.put("itm-sourdough", listItemMap("Sourdough Bread", "cat-bakery", "Bakery", "1 loaf", "Sliced", false, null, now));
        activeItems.put("itm-pasta", listItemMap("Spaghetti Pasta", "cat-pantry", "Pantry", "2 packs", "", false, null, now));
        activeItems.put("itm-peas", listItemMap("Frozen Peas", "cat-frozen", "Frozen", "1 bag", "", false, null, now)); // Unmapped in FreshMart
        activeItems.put("itm-dish-soap", listItemMap("Dish Soap", "cat-household", "Household", "1", "Citrus", false, null, now)); // Unmapped in FreshMart
        activeItems.put("itm-lamb-chops", listItemMap("Lamb Chops", "cat-butcher", "Butcher", "6 pack", "Trimmed", false, null, now)); // Excluded in FreshMart

        Map<String, Object> activeList = new HashMap<>();
        activeList.put("name", "Home - Weekly Shop");
        activeList.put("status", "ACTIVE");
        activeList.put("targetStoreId", "store-freshmart");
        activeList.put("createdAt", now.toString());
        activeList.put("completedAt", null);
        activeList.put("items", activeItems);
        FirestoreFuture.await(hhRef.collection("shoppingLists").document("lst-weekly-shop").set(activeList));

        // 8. Archived shopping list
        Instant lastWeek = now.minus(Duration.ofDays(7));
        Map<String, Object> archivedItems = new LinkedHashMap<>();
        archivedItems.put("itm-apples", listItemMap("Honeycrisp Apples", "cat-produce", "Produce", "6", "", true, lastWeek, lastWeek));
        archivedItems.put("itm-yogurt", listItemMap("Greek Yogurt", "cat-dairy", "Dairy", "1 tub", "", true, lastWeek, lastWeek));
        archivedItems.put("itm-olive-oil", listItemMap("Extra Virgin Olive Oil", "cat-pantry", "Pantry", "1", "", true, lastWeek, lastWeek));

        Map<String, Object> archivedList = new HashMap<>();
        archivedList.put("name", "Home - Last Week");
        archivedList.put("status", "ARCHIVED");
        archivedList.put("targetStoreId", "store-freshmart");
        archivedList.put("createdAt", lastWeek.minus(Duration.ofHours(2)).toString());
        archivedList.put("completedAt", lastWeek.toString());
        archivedList.put("items", archivedItems);
        FirestoreFuture.await(hhRef.collection("shoppingLists").document("lst-last-week").set(archivedList));

        return new SeedResult(
                householdId,
                4,
                categories.size(),
                items.size(),
                8,
                3,
                3,
                "lst-weekly-shop",
                "lst-last-week"
        );
    }

    @PostMapping("/reset")
    public Map<String, Object> reset() throws IOException, InterruptedException {
        String effectiveEmulator = (emulatorHost != null && !emulatorHost.isBlank())
                ? emulatorHost.trim()
                : System.getenv().getOrDefault("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8085");
        String url = "http://" + effectiveEmulator + "/emulator/v1/projects/" + projectId + "/databases/(default)/documents";
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .DELETE()
                .build();
        HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            throw new IllegalStateException("Failed to reset Firestore emulator: HTTP " + resp.statusCode() + " " + resp.body());
        }
        return Map.of("reset", true, "status", resp.statusCode());
    }

    @PostMapping("/switch-persona")
    public Map<String, Object> switchPersona(
            @RequestBody SwitchPersonaRequest request,
            HttpServletResponse response
    ) {
        DocumentReference userRef = firestore.collection("users").document(request.userId());
        DocumentSnapshot userSnap = FirestoreFuture.await(userRef.get());
        if (!userSnap.exists()) {
            throw new ResourceNotFoundException("Dev persona user not found: " + request.userId());
        }

        if (request.superAdmin() != null) {
            FirestoreFuture.await(userRef.update("isSuperAdmin", request.superAdmin()));
        }

        if (request.householdId() != null && !request.householdId().isBlank() && request.role() != null) {
            String hhId = request.householdId().trim();
            FirestoreFuture.await(userRef.update(FieldPath.of("memberships", hhId), request.role().name()));
            DocumentReference hhRef = firestore.collection("households").document(hhId);
            DocumentSnapshot hhSnap = FirestoreFuture.await(hhRef.get());
            if (hhSnap.exists()) {
                Map<String, Object> member = memberMap(
                        userSnap.getString("email") != null ? userSnap.getString("email") : "",
                        userSnap.getString("displayName") != null ? userSnap.getString("displayName") : request.userId(),
                        request.role()
                );
                FirestoreFuture.await(hhRef.update(FieldPath.of("members", request.userId()), member));
            }
        }

        ResponseCookie cookie = ResponseCookie.from(LocalDevAuthFilter.DEV_USER_COOKIE, request.userId())
                .httpOnly(true)
                .secure(false)
                .path("/")
                .maxAge(Duration.ofDays(7))
                .sameSite("Lax")
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());

        DocumentSnapshot updated = FirestoreFuture.await(userRef.get());
        return userToMap(updated);
    }

    @GetMapping("/personas")
    public PersonasResponse listPersonas() {
        QuerySnapshot usersSnap = FirestoreFuture.await(firestore.collection("users").get());
        List<Map<String, Object>> users = new ArrayList<>();
        for (DocumentSnapshot doc : usersSnap.getDocuments()) {
            users.add(userToMap(doc));
        }

        QuerySnapshot householdsSnap = FirestoreFuture.await(firestore.collection("households").get());
        List<Map<String, Object>> households = new ArrayList<>();
        for (DocumentSnapshot doc : householdsSnap.getDocuments()) {
            Map<String, Object> hh = new LinkedHashMap<>();
            hh.put("householdId", doc.getId());
            hh.put("name", doc.getString("name"));
            hh.put("members", doc.get("members"));
            hh.put("attachedStoreIds", doc.get("attachedStoreIds"));
            households.add(hh);
        }

        return new PersonasResponse(users, households);
    }

    private void saveUser(
            String userId,
            String googleSub,
            String email,
            String displayName,
            boolean isSuperAdmin,
            Map<String, String> memberships
    ) {
        Map<String, Object> doc = new HashMap<>();
        doc.put("googleSub", googleSub);
        doc.put("email", email);
        doc.put("displayName", displayName);
        doc.put("isSuperAdmin", isSuperAdmin);
        doc.put("memberships", memberships);
        FirestoreFuture.await(firestore.collection("users").document(userId).set(doc));
    }

    private Map<String, Object> memberMap(String email, String displayName, HouseholdRole role) {
        Map<String, Object> m = new HashMap<>();
        m.put("email", email);
        m.put("displayName", displayName);
        m.put("role", role.name());
        return m;
    }

    private void savePantry(DocumentReference hhRef, String itemId, boolean required, String notes, Instant now) {
        Map<String, Object> doc = new HashMap<>();
        doc.put("isRequiredForPurchase", required);
        doc.put("notes", notes);
        doc.put("updatedAt", now.toString());
        FirestoreFuture.await(hhRef.collection("pantry").document(itemId).set(doc));
    }

    private void saveStore(
            String storeId,
            String name,
            String ownerUserId,
            String householdId,
            boolean isPublic,
            Map<String, Object> aisleDirectory
    ) {
        Map<String, Object> doc = new HashMap<>();
        doc.put("name", name);
        doc.put("ownerUserId", ownerUserId);
        doc.put("householdId", householdId);
        doc.put("isPublic", isPublic);
        doc.put("aisleDirectory", aisleDirectory);
        FirestoreFuture.await(firestore.collection("stores").document(storeId).set(doc));
    }

    private Map<String, Object> aisleMap(String aisleLabel, int sortOrder, boolean isExcluded) {
        Map<String, Object> m = new HashMap<>();
        m.put("aisleLabel", aisleLabel);
        m.put("sortOrder", sortOrder);
        m.put("isExcluded", isExcluded);
        return m;
    }

    private Map<String, Object> listItemMap(
            String name,
            String categoryId,
            String categoryName,
            String quantity,
            String notes,
            boolean isPurchased,
            Instant purchasedAt,
            Instant updatedAt
    ) {
        Map<String, Object> m = new HashMap<>();
        m.put("name", name);
        m.put("categoryId", categoryId);
        m.put("categoryName", categoryName);
        m.put("quantity", quantity);
        m.put("notes", notes);
        m.put("isPurchased", isPurchased);
        m.put("purchasedAt", purchasedAt != null ? purchasedAt.toString() : null);
        m.put("updatedAt", updatedAt.toString());
        return m;
    }

    private Map<String, Object> userToMap(DocumentSnapshot doc) {
        Map<String, Object> u = new LinkedHashMap<>();
        u.put("userId", doc.getId());
        u.put("email", doc.getString("email"));
        u.put("displayName", doc.getString("displayName"));
        u.put("isSuperAdmin", Boolean.TRUE.equals(doc.getBoolean("isSuperAdmin")));
        u.put("memberships", doc.get("memberships"));
        return u;
    }

    private record SeedItem(String itemId, String name, String categoryId, String categoryName, String defaultNotes) {
    }
}
