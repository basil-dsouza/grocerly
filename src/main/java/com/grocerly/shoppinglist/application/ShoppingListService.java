package com.grocerly.shoppinglist.application;

import com.grocerly.catalog.CatalogItemView;
import com.grocerly.catalog.CatalogLookupApi;
import com.grocerly.identity.CurrentUserProvider;
import com.grocerly.identity.HouseholdAccessApi;
import com.grocerly.shared.AuthenticatedUser;
import com.grocerly.shared.BadRequestException;
import com.grocerly.shared.ConflictException;
import com.grocerly.shared.HouseholdRole;
import com.grocerly.shared.ResourceNotFoundException;
import com.grocerly.shared.ShoppingListCompletedEvent;
import com.grocerly.shoppinglist.ShoppingListPushApi;
import com.grocerly.shoppinglist.domain.PurchaseUpdateResult;
import com.grocerly.shoppinglist.domain.ShoppingList;
import com.grocerly.shoppinglist.domain.ShoppingListItem;
import com.grocerly.shoppinglist.domain.ShoppingListStatus;
import com.grocerly.store.StoreLayoutView;
import com.grocerly.store.StoreLookupApi;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class ShoppingListService implements ShoppingListPushApi {

    private final ShoppingListRepository shoppingListRepository;
    private final HouseholdAccessApi householdAccessApi;
    private final CurrentUserProvider currentUserProvider;
    private final CatalogLookupApi catalogLookupApi;
    private final StoreLookupApi storeLookupApi;
    private final ApplicationEventPublisher eventPublisher;

    public ShoppingListService(
            ShoppingListRepository shoppingListRepository,
            HouseholdAccessApi householdAccessApi,
            CurrentUserProvider currentUserProvider,
            CatalogLookupApi catalogLookupApi,
            StoreLookupApi storeLookupApi,
            ApplicationEventPublisher eventPublisher
    ) {
        this.shoppingListRepository = shoppingListRepository;
        this.householdAccessApi = householdAccessApi;
        this.currentUserProvider = currentUserProvider;
        this.catalogLookupApi = catalogLookupApi;
        this.storeLookupApi = storeLookupApi;
        this.eventPublisher = eventPublisher;
    }

    public record ShoppingListDetailView(
            String listId,
            String householdId,
            String name,
            ShoppingListStatus status,
            String targetStoreId,
            Instant createdAt,
            Instant completedAt,
            Map<String, ShoppingListItem> items,
            StoreLayoutView targetStore
    ) {
    }

    public List<ShoppingList> listLists(String householdId, ShoppingListStatus statusFilter) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.SHOPPER);
        return shoppingListRepository.findAll(householdId, statusFilter).stream()
                .sorted(Comparator.comparing(ShoppingList::createdAt).reversed())
                .toList();
    }

    public ShoppingList createList(String householdId, String name, String targetStoreId) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);

        String resolvedName = (name == null || name.isBlank())
                ? defaultListName(householdId)
                : name.trim();
        String resolvedStoreId = normalizeOptionalStoreId(householdId, targetStoreId);
        String listId = "lst-" + UUID.randomUUID().toString().substring(0, 12);

        ShoppingList list = new ShoppingList(
                listId,
                householdId,
                resolvedName,
                ShoppingListStatus.ACTIVE,
                resolvedStoreId,
                Instant.now(),
                null,
                new LinkedHashMap<>()
        );
        shoppingListRepository.save(list);
        return list;
    }

    public ShoppingListDetailView getList(String householdId, String listId) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.SHOPPER);

        ShoppingList list = shoppingListRepository.findById(householdId, listId)
                .orElseThrow(() -> new ResourceNotFoundException("Shopping list not found"));
        StoreLayoutView storeView = (list.targetStoreId() != null && !list.targetStoreId().isBlank())
                ? storeLookupApi.getStoreForHousehold(householdId, list.targetStoreId()).orElse(null)
                : null;

        return toDetailView(list, storeView);
    }

    public ShoppingListDetailView updateList(String householdId, String listId, String name, String targetStoreId) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);

        ShoppingList existing = requireActiveList(householdId, listId);
        boolean updateName = name != null;
        String nextName = existing.name();
        if (updateName) {
            if (name.isBlank()) {
                throw new BadRequestException("List name cannot be blank");
            }
            nextName = name.trim();
        }

        boolean updateStore = targetStoreId != null;
        String nextStoreId = existing.targetStoreId();
        if (updateStore) {
            nextStoreId = targetStoreId.isBlank() ? null : normalizeOptionalStoreId(householdId, targetStoreId);
        }

        shoppingListRepository.updateMetadata(householdId, listId, nextName, nextStoreId, updateName, updateStore);
        return getList(householdId, listId);
    }

    public void deleteList(String householdId, String listId) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);

        shoppingListRepository.findById(householdId, listId)
                .orElseThrow(() -> new ResourceNotFoundException("Shopping list not found"));
        shoppingListRepository.delete(householdId, listId);
    }

    public ShoppingListItem addItem(
            String householdId,
            String listId,
            String itemId,
            String name,
            String categoryId,
            String categoryName,
            String quantity,
            String notes
    ) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);

        ShoppingList list = requireActiveList(householdId, listId);
        CatalogItemView catalogItem;
        if (itemId != null && !itemId.isBlank()) {
            String trimmedId = itemId.trim();
            if (list.items().containsKey(trimmedId)) {
                throw new ConflictException("DUPLICATE_ITEM", "Item is already on this shopping list");
            }
            catalogItem = catalogLookupApi.findItem(householdId, trimmedId)
                    .orElseThrow(() -> new ResourceNotFoundException("Catalog item not found"));
            if (catalogItem.deleted()) {
                throw new ConflictException("ITEM_DELETED", "Cannot add a soft-deleted catalog item");
            }
        } else {
            if (name == null || name.isBlank()) {
                throw new BadRequestException("Item name is required when creating an item inline");
            }
            catalogItem = catalogLookupApi.createInlineItem(householdId, name, categoryId, categoryName, notes);
        }

        Instant now = Instant.now();
        ShoppingListItem newItem = new ShoppingListItem(
                catalogItem.itemId(),
                catalogItem.name(),
                safeString(catalogItem.categoryId()),
                safeString(catalogItem.categoryName()),
                normalizeQuantity(quantity),
                notes != null ? notes.trim() : safeString(catalogItem.defaultNotes()),
                false,
                null,
                now
        );
        shoppingListRepository.addItemIfAbsentInTransaction(householdId, listId, newItem);
        return newItem;
    }

    public ShoppingListItem upsertItem(
            String householdId,
            String listId,
            String itemId,
            String name,
            String categoryId,
            String categoryName,
            String quantity,
            String notes
    ) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);

        ShoppingList list = requireActiveList(householdId, listId);
        ShoppingListItem existingOnList = list.items().get(itemId);
        CatalogItemView catalogItem = catalogLookupApi.findItem(householdId, itemId).orElse(null);

        String resolvedName;
        String resolvedCategoryId;
        String resolvedCategoryName;
        String resolvedNotes;

        if (catalogItem != null) {
            resolvedName = (name != null && !name.isBlank()) ? name.trim() : catalogItem.name();
            resolvedCategoryId = (categoryId != null && !categoryId.isBlank()) ? categoryId.trim() : safeString(catalogItem.categoryId());
            resolvedCategoryName = (categoryName != null && !categoryName.isBlank()) ? categoryName.trim() : safeString(catalogItem.categoryName());
            resolvedNotes = notes != null ? notes.trim() : (existingOnList != null ? existingOnList.notes() : safeString(catalogItem.defaultNotes()));
        } else {
            if (name == null || name.isBlank()) {
                if (existingOnList != null) {
                    resolvedName = existingOnList.name();
                } else {
                    throw new BadRequestException("Item name is required");
                }
            } else {
                resolvedName = name.trim();
            }
            resolvedCategoryId = categoryId != null ? categoryId.trim() : (existingOnList != null ? existingOnList.categoryId() : "");
            resolvedCategoryName = categoryName != null ? categoryName.trim() : (existingOnList != null ? existingOnList.categoryName() : "");
            resolvedNotes = notes != null ? notes.trim() : (existingOnList != null ? existingOnList.notes() : "");
        }

        boolean purchased = existingOnList != null && existingOnList.isPurchased();
        Instant purchasedAt = existingOnList != null ? existingOnList.purchasedAt() : null;

        ShoppingListItem item = new ShoppingListItem(
                itemId,
                resolvedName,
                resolvedCategoryId,
                resolvedCategoryName,
                normalizeQuantity(quantity),
                resolvedNotes,
                purchased,
                purchasedAt,
                Instant.now()
        );
        shoppingListRepository.putItem(householdId, listId, item);
        return item;
    }

    public PurchaseUpdateResult setPurchased(
            String householdId,
            String listId,
            String itemId,
            boolean isPurchased,
            String fallbackItemName
    ) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.SHOPPER);

        String fallback = (fallbackItemName != null && !fallbackItemName.isBlank())
                ? fallbackItemName.trim()
                : catalogLookupApi.findItem(householdId, itemId).map(CatalogItemView::name).orElse(itemId);

        return shoppingListRepository.setPurchasedInTransaction(
                householdId,
                listId,
                itemId,
                isPurchased,
                Instant.now(),
                fallback
        );
    }

    public void removeItem(String householdId, String listId, String itemId) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);

        requireActiveList(householdId, listId);
        shoppingListRepository.removeItem(householdId, listId, itemId);
    }

    public ShoppingList completeList(
            String householdId,
            String listId,
            boolean clearReplenishmentFlags,
            boolean addPurchasedAsStaples
    ) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);

        ShoppingList list = requireActiveList(householdId, listId);
        List<String> purchasedItemIds = list.items().values().stream()
                .filter(ShoppingListItem::isPurchased)
                .map(ShoppingListItem::itemId)
                .toList();

        Instant completedAt = Instant.now();
        shoppingListRepository.markArchived(householdId, listId, completedAt);

        eventPublisher.publishEvent(new ShoppingListCompletedEvent(
                householdId,
                listId,
                purchasedItemIds,
                clearReplenishmentFlags,
                addPurchasedAsStaples
        ));

        return new ShoppingList(
                list.listId(),
                list.householdId(),
                list.name(),
                ShoppingListStatus.ARCHIVED,
                list.targetStoreId(),
                list.createdAt(),
                completedAt,
                list.items()
        );
    }

    public ShoppingList cloneList(String householdId, String listId, String newName) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);

        ShoppingList source = shoppingListRepository.findById(householdId, listId)
                .orElseThrow(() -> new ResourceNotFoundException("Shopping list not found"));

        String resolvedName = (newName == null || newName.isBlank())
                ? defaultListName(householdId)
                : newName.trim();
        Instant now = Instant.now();
        Map<String, ShoppingListItem> clonedItems = new LinkedHashMap<>();
        source.items().forEach((id, item) -> clonedItems.put(id, new ShoppingListItem(
                item.itemId(),
                item.name(),
                item.categoryId(),
                item.categoryName(),
                item.quantity(),
                item.notes(),
                false,
                null,
                now
        )));

        String newListId = "lst-" + UUID.randomUUID().toString().substring(0, 12);
        ShoppingList cloned = new ShoppingList(
                newListId,
                householdId,
                resolvedName,
                ShoppingListStatus.ACTIVE,
                source.targetStoreId(),
                now,
                null,
                clonedItems
        );
        shoppingListRepository.save(cloned);
        return cloned;
    }

    @Override
    public PushResult pushItemsToList(String householdId, String listId, List<PushItemRequest> items) {
        if (items == null || items.isEmpty()) {
            requireActiveList(householdId, listId);
            return new PushResult(0, 0);
        }
        Instant now = Instant.now();
        List<ShoppingListItem> candidates = new ArrayList<>(items.size());
        for (PushItemRequest req : items) {
            candidates.add(new ShoppingListItem(
                    req.itemId(),
                    req.name(),
                    safeString(req.categoryId()),
                    safeString(req.categoryName()),
                    normalizeQuantity(req.quantity()),
                    safeString(req.notes()),
                    false,
                    null,
                    now
            ));
        }
        return shoppingListRepository.addMissingItemsInTransaction(householdId, listId, candidates);
    }

    private ShoppingList requireActiveList(String householdId, String listId) {
        ShoppingList list = shoppingListRepository.findById(householdId, listId)
                .orElseThrow(() -> new ResourceNotFoundException("Shopping list not found"));
        if (list.status() != ShoppingListStatus.ACTIVE) {
            throw new ConflictException("LIST_ARCHIVED", "Cannot modify an archived shopping list");
        }
        return list;
    }

    private String defaultListName(String householdId) {
        String householdName = householdAccessApi.getHouseholdName(householdId);
        return householdName + " - " + LocalDate.now();
    }

    private String normalizeOptionalStoreId(String householdId, String targetStoreId) {
        if (targetStoreId == null || targetStoreId.isBlank()) {
            return null;
        }
        String trimmed = targetStoreId.trim();
        storeLookupApi.getStoreForHousehold(householdId, trimmed)
                .orElseThrow(() -> new ResourceNotFoundException("Store is not accessible for this household"));
        return trimmed;
    }

    private String normalizeQuantity(String quantity) {
        return (quantity == null || quantity.isBlank()) ? "1" : quantity.trim();
    }

    private String safeString(String value) {
        return value != null ? value.trim() : "";
    }

    private ShoppingListDetailView toDetailView(ShoppingList list, StoreLayoutView storeView) {
        return new ShoppingListDetailView(
                list.listId(),
                list.householdId(),
                list.name(),
                list.status(),
                list.targetStoreId(),
                list.createdAt(),
                list.completedAt(),
                list.items(),
                storeView
        );
    }
}
