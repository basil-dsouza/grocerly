package com.grocerly.catalog.application;

import com.grocerly.catalog.CatalogItemView;
import com.grocerly.catalog.CatalogLookupApi;
import com.grocerly.catalog.domain.HouseholdItem;
import com.grocerly.catalog.domain.ItemCategory;
import com.grocerly.identity.CurrentUserProvider;
import com.grocerly.identity.HouseholdAccessApi;
import com.grocerly.shared.AuthenticatedUser;
import com.grocerly.shared.BadRequestException;
import com.grocerly.shared.ConflictException;
import com.grocerly.shared.HouseholdRole;
import com.grocerly.shared.ResourceNotFoundException;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
public class CatalogService implements CatalogLookupApi {

    private final CatalogRepository catalogRepository;
    private final HouseholdAccessApi householdAccessApi;
    private final CurrentUserProvider currentUserProvider;

    public CatalogService(
            CatalogRepository catalogRepository,
            HouseholdAccessApi householdAccessApi,
            CurrentUserProvider currentUserProvider
    ) {
        this.catalogRepository = catalogRepository;
        this.householdAccessApi = householdAccessApi;
        this.currentUserProvider = currentUserProvider;
    }

    public List<HouseholdItem> listItems(String householdId, boolean includeDeleted) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.SHOPPER);
        return catalogRepository.findAllItems(householdId, includeDeleted).stream()
                .sorted(Comparator.comparing(HouseholdItem::name, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    public HouseholdItem createItem(
            String householdId,
            String name,
            String categoryId,
            String categoryName,
            String defaultNotes
    ) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);
        return saveNewItem(householdId, name, categoryId, categoryName, defaultNotes);
    }

    public HouseholdItem updateItem(
            String householdId,
            String itemId,
            String name,
            String categoryId,
            String categoryName,
            String defaultNotes
    ) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);
        HouseholdItem existing = catalogRepository.findItem(householdId, itemId)
                .orElseThrow(() -> new ResourceNotFoundException("Catalog item not found"));
        if (existing.isDeleted()) {
            throw new ConflictException("ITEM_DELETED", "Cannot edit a soft-deleted catalog item");
        }
        String trimmedName = requireName(name, "Item name is required");
        ResolvedCategory resolved = resolveOrCreateCategory(householdId, categoryId, categoryName);

        HouseholdItem updated = new HouseholdItem(
                existing.itemId(),
                trimmedName,
                resolved.id(),
                resolved.name(),
                defaultNotes != null ? defaultNotes.trim() : "",
                false,
                existing.createdAt()
        );
        catalogRepository.saveItem(householdId, updated);
        return updated;
    }

    public void softDeleteItem(String householdId, String itemId) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);
        catalogRepository.findItem(householdId, itemId)
                .orElseThrow(() -> new ResourceNotFoundException("Catalog item not found"));
        catalogRepository.softDeleteItem(householdId, itemId);
    }

    public List<ItemCategory> listCategories(String householdId) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.SHOPPER);
        return catalogRepository.findAllCategories(householdId).stream()
                .sorted(Comparator.comparing(ItemCategory::name, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    public ItemCategory createCategory(String householdId, String name) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);
        String trimmed = requireName(name, "Category name is required");
        return catalogRepository.findCategoryByName(householdId, trimmed)
                .orElseGet(() -> {
                    ItemCategory category = new ItemCategory("cat-" + UUID.randomUUID().toString().substring(0, 10), trimmed);
                    catalogRepository.saveCategory(householdId, category);
                    return category;
                });
    }

    public void deleteCategory(String householdId, String categoryId) {
        AuthenticatedUser user = currentUserProvider.requireCurrentUser();
        householdAccessApi.requireRole(user.userId(), householdId, HouseholdRole.MANAGER);
        catalogRepository.deleteCategory(householdId, categoryId);
    }

    @Override
    public Optional<CatalogItemView> findItem(String householdId, String itemId) {
        return catalogRepository.findItem(householdId, itemId).map(this::toView);
    }

    @Override
    public Map<String, CatalogItemView> findItemsByIds(String householdId, Collection<String> itemIds) {
        Map<String, CatalogItemView> map = new LinkedHashMap<>();
        if (itemIds == null || itemIds.isEmpty()) {
            return map;
        }
        for (HouseholdItem item : catalogRepository.findItemsByIds(householdId, itemIds)) {
            map.put(item.itemId(), toView(item));
        }
        return map;
    }

    @Override
    public CatalogItemView createInlineItem(
            String householdId,
            String name,
            String categoryId,
            String categoryName,
            String defaultNotes
    ) {
        return toView(saveNewItem(householdId, name, categoryId, categoryName, defaultNotes));
    }

    private HouseholdItem saveNewItem(
            String householdId,
            String name,
            String categoryId,
            String categoryName,
            String defaultNotes
    ) {
        String trimmedName = requireName(name, "Item name is required");
        ResolvedCategory resolved = resolveOrCreateCategory(householdId, categoryId, categoryName);
        String itemId = "itm-" + UUID.randomUUID().toString().substring(0, 12);
        HouseholdItem item = new HouseholdItem(
                itemId,
                trimmedName,
                resolved.id(),
                resolved.name(),
                defaultNotes != null ? defaultNotes.trim() : "",
                false,
                Instant.now()
        );
        catalogRepository.saveItem(householdId, item);
        return item;
    }

    private ResolvedCategory resolveOrCreateCategory(String householdId, String categoryId, String categoryName) {
        if (categoryId != null && !categoryId.isBlank()) {
            Optional<ItemCategory> byId = catalogRepository.findCategoryById(householdId, categoryId.trim());
            if (byId.isPresent()) {
                return new ResolvedCategory(byId.get().categoryId(), byId.get().name());
            }
        }
        if (categoryName != null && !categoryName.isBlank()) {
            String trimmed = categoryName.trim();
            ItemCategory cat = catalogRepository.findCategoryByName(householdId, trimmed)
                    .orElseGet(() -> {
                        ItemCategory created = new ItemCategory("cat-" + UUID.randomUUID().toString().substring(0, 10), trimmed);
                        catalogRepository.saveCategory(householdId, created);
                        return created;
                    });
            return new ResolvedCategory(cat.categoryId(), cat.name());
        }
        return new ResolvedCategory("", "");
    }

    private String requireName(String value, String message) {
        if (value == null || value.isBlank()) {
            throw new BadRequestException(message);
        }
        return value.trim();
    }

    private CatalogItemView toView(HouseholdItem item) {
        return new CatalogItemView(
                item.itemId(),
                item.name(),
                item.categoryId(),
                item.categoryName(),
                item.defaultNotes(),
                item.isDeleted()
        );
    }

    private record ResolvedCategory(String id, String name) {
    }
}
