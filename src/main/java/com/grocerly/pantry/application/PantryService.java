package com.grocerly.pantry.application;

import com.grocerly.catalog.CatalogItemView;
import com.grocerly.catalog.CatalogLookupApi;
import com.grocerly.identity.CurrentUserProvider;
import com.grocerly.identity.HouseholdAccessApi;
import com.grocerly.pantry.domain.PantryEntry;
import com.grocerly.shared.AuthenticatedUser;
import com.grocerly.shared.BadRequestException;
import com.grocerly.shared.ConflictException;
import com.grocerly.shared.HouseholdRole;
import com.grocerly.shared.ResourceNotFoundException;
import com.grocerly.shared.ShoppingListCompletedEvent;
import com.grocerly.shoppinglist.ShoppingListPushApi;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Service
public class PantryService {

    private final PantryRepository pantryRepository;
    private final HouseholdAccessApi householdAccessApi;
    private final CurrentUserProvider currentUserProvider;
    private final CatalogLookupApi catalogLookupApi;
    private final ShoppingListPushApi shoppingListPushApi;

    public PantryService(
            PantryRepository pantryRepository,
            HouseholdAccessApi householdAccessApi,
            CurrentUserProvider currentUserProvider,
            CatalogLookupApi catalogLookupApi,
            ShoppingListPushApi shoppingListPushApi
    ) {
        this.pantryRepository = pantryRepository;
        this.householdAccessApi = householdAccessApi;
        this.currentUserProvider = currentUserProvider;
        this.catalogLookupApi = catalogLookupApi;
        this.shoppingListPushApi = shoppingListPushApi;
    }

    public record PantryItemView(
            String itemId,
            String name,
            String categoryId,
            String categoryName,
            String defaultNotes,
            boolean catalogDeleted,
            boolean isRequiredForPurchase,
            String notes,
            Instant updatedAt
    ) {
    }

    public List<PantryItemView> listPantry(String householdId) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.SHOPPER);

        List<PantryEntry> entries = pantryRepository.findAll(householdId);
        List<String> ids = entries.stream().map(PantryEntry::itemId).toList();
        Map<String, CatalogItemView> catalog = catalogLookupApi.findItemsByIds(householdId, ids);

        return entries.stream()
                .map(entry -> toView(entry, catalog.get(entry.itemId())))
                .sorted(Comparator.comparing(PantryItemView::name, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    public PantryItemView addStaple(
            String householdId,
            String itemId,
            String name,
            String categoryId,
            String categoryName,
            String notes,
            boolean requiredForPurchase
    ) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);

        CatalogItemView catalogItem;
        if (itemId != null && !itemId.isBlank()) {
            catalogItem = catalogLookupApi.findItem(householdId, itemId.trim())
                    .orElseThrow(() -> new ResourceNotFoundException("Catalog item not found"));
            if (catalogItem.deleted()) {
                throw new ConflictException("ITEM_DELETED", "Cannot add a soft-deleted catalog item to pantry");
            }
        } else {
            if (name == null || name.isBlank()) {
                throw new BadRequestException("Item name is required when adding a pantry staple inline");
            }
            catalogItem = catalogLookupApi.createInlineItem(householdId, name, categoryId, categoryName, notes);
        }

        PantryEntry entry = new PantryEntry(
                catalogItem.itemId(),
                requiredForPurchase,
                notes != null ? notes.trim() : "",
                Instant.now()
        );
        pantryRepository.save(householdId, entry);
        return toView(entry, catalogItem);
    }

    public PantryItemView updateStaple(
            String householdId,
            String itemId,
            Boolean requiredForPurchase,
            String notes
    ) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);

        PantryEntry existing = pantryRepository.findById(householdId, itemId)
                .orElseThrow(() -> new ResourceNotFoundException("Pantry staple not found"));

        boolean nextRequired = requiredForPurchase != null ? requiredForPurchase : existing.isRequiredForPurchase();
        String nextNotes = notes != null ? notes.trim() : existing.notes();
        Instant now = Instant.now();

        pantryRepository.updateFlags(householdId, itemId, nextRequired, nextNotes, now);
        CatalogItemView catalogItem = catalogLookupApi.findItem(householdId, itemId).orElse(null);
        return toView(new PantryEntry(itemId, nextRequired, nextNotes, now), catalogItem);
    }

    public void removeStaple(String householdId, String itemId) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);

        pantryRepository.delete(householdId, itemId);
    }

    public ShoppingListPushApi.PushResult pushItemToList(
            String householdId,
            String itemId,
            String listId,
            String quantity
    ) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);

        PantryEntry entry = pantryRepository.findById(householdId, itemId)
                .orElseThrow(() -> new ResourceNotFoundException("Pantry staple not found"));
        CatalogItemView catalogItem = catalogLookupApi.findItem(householdId, itemId)
                .orElseThrow(() -> new ResourceNotFoundException("Catalog item not found"));

        String notes = (entry.notes() != null && !entry.notes().isBlank())
                ? entry.notes()
                : (catalogItem.defaultNotes() != null ? catalogItem.defaultNotes() : "");

        ShoppingListPushApi.PushItemRequest req = new ShoppingListPushApi.PushItemRequest(
                entry.itemId(),
                catalogItem.name(),
                catalogItem.categoryId(),
                catalogItem.categoryName(),
                quantity,
                notes
        );
        return shoppingListPushApi.pushItemsToList(householdId, listId, List.of(req));
    }

    public ShoppingListPushApi.PushResult pushFlaggedItemsToList(String householdId, String listId) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);

        List<PantryEntry> flagged = pantryRepository.findAll(householdId).stream()
                .filter(PantryEntry::isRequiredForPurchase)
                .toList();
        if (flagged.isEmpty()) {
            return shoppingListPushApi.pushItemsToList(householdId, listId, List.of());
        }

        List<String> ids = flagged.stream().map(PantryEntry::itemId).toList();
        Map<String, CatalogItemView> catalog = catalogLookupApi.findItemsByIds(householdId, ids);
        List<ShoppingListPushApi.PushItemRequest> requests = new ArrayList<>();

        for (PantryEntry entry : flagged) {
            CatalogItemView cat = catalog.get(entry.itemId());
            if (cat == null || cat.deleted()) {
                continue;
            }
            String notes = (entry.notes() != null && !entry.notes().isBlank())
                    ? entry.notes()
                    : (cat.defaultNotes() != null ? cat.defaultNotes() : "");
            requests.add(new ShoppingListPushApi.PushItemRequest(
                    entry.itemId(),
                    cat.name(),
                    cat.categoryId(),
                    cat.categoryName(),
                    "1",
                    notes
            ));
        }
        return shoppingListPushApi.pushItemsToList(householdId, listId, requests);
    }

    @EventListener
    public void onShoppingListCompleted(ShoppingListCompletedEvent event) {
        if (event.purchasedItemIds() == null || event.purchasedItemIds().isEmpty()) {
            return;
        }
        if (!event.clearReplenishmentFlags() && !event.addPurchasedAsStaples()) {
            return;
        }

        Instant now = Instant.now();
        for (String itemId : event.purchasedItemIds()) {
            Optional<PantryEntry> existing = pantryRepository.findById(event.householdId(), itemId);
            if (existing.isPresent()) {
                if (event.clearReplenishmentFlags() && existing.get().isRequiredForPurchase()) {
                    pantryRepository.updateFlags(
                            event.householdId(),
                            itemId,
                            false,
                            existing.get().notes(),
                            now
                    );
                }
            } else if (event.addPurchasedAsStaples()) {
                pantryRepository.save(event.householdId(), new PantryEntry(itemId, false, "", now));
            }
        }
    }

    private PantryItemView toView(PantryEntry entry, CatalogItemView cat) {
        return new PantryItemView(
                entry.itemId(),
                cat != null ? cat.name() : entry.itemId(),
                cat != null && cat.categoryId() != null ? cat.categoryId() : "",
                cat != null && cat.categoryName() != null ? cat.categoryName() : "",
                cat != null && cat.defaultNotes() != null ? cat.defaultNotes() : "",
                cat != null && cat.deleted(),
                entry.isRequiredForPurchase(),
                entry.notes() != null ? entry.notes() : "",
                entry.updatedAt()
        );
    }
}
