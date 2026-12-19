package com.grocerly.shoppinglist.infrastructure;

import com.grocerly.shared.BadRequestException;
import com.grocerly.shoppinglist.application.ShoppingListService;
import com.grocerly.shoppinglist.domain.PurchaseUpdateResult;
import com.grocerly.shoppinglist.domain.ShoppingList;
import com.grocerly.shoppinglist.domain.ShoppingListItem;
import com.grocerly.shoppinglist.domain.ShoppingListStatus;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/households/{householdId}/shopping-lists")
public class ShoppingListController {

    private final ShoppingListService shoppingListService;

    public ShoppingListController(ShoppingListService shoppingListService) {
        this.shoppingListService = shoppingListService;
    }

    public record CreateListRequest(String name, String targetStoreId) {
    }

    public record UpdateListRequest(String name, String targetStoreId) {
    }

    public record AddItemRequest(
            String itemId,
            String name,
            String categoryId,
            String categoryName,
            String quantity,
            String notes
    ) {
    }

    public record UpsertItemRequest(
            String name,
            String categoryId,
            String categoryName,
            String quantity,
            String notes
    ) {
    }

    public record SetPurchasedRequest(Boolean isPurchased, Boolean purchased, String itemName) {
        boolean resolvedPurchased() {
            if (isPurchased != null) {
                return isPurchased;
            }
            if (purchased != null) {
                return purchased;
            }
            throw new BadRequestException("isPurchased (or purchased) boolean is required");
        }
    }

    public record CompleteListRequest(Boolean clearReplenishmentFlags, Boolean addPurchasedAsStaples) {
    }

    public record CloneListRequest(String name) {
    }

    @GetMapping
    public List<ShoppingList> list(
            @PathVariable String householdId,
            @RequestParam(required = false) ShoppingListStatus status
    ) {
        return shoppingListService.listLists(householdId, status);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ShoppingList create(
            @PathVariable String householdId,
            @RequestBody(required = false) CreateListRequest request
    ) {
        return shoppingListService.createList(
                householdId,
                request != null ? request.name() : null,
                request != null ? request.targetStoreId() : null
        );
    }

    @GetMapping("/{listId}")
    public ShoppingListService.ShoppingListDetailView get(
            @PathVariable String householdId,
            @PathVariable String listId
    ) {
        return shoppingListService.getList(householdId, listId);
    }

    @PatchMapping("/{listId}")
    public ShoppingListService.ShoppingListDetailView update(
            @PathVariable String householdId,
            @PathVariable String listId,
            @RequestBody UpdateListRequest request
    ) {
        return shoppingListService.updateList(householdId, listId, request.name(), request.targetStoreId());
    }

    @DeleteMapping("/{listId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(
            @PathVariable String householdId,
            @PathVariable String listId
    ) {
        shoppingListService.deleteList(householdId, listId);
    }

    @PostMapping("/{listId}/items")
    @ResponseStatus(HttpStatus.CREATED)
    public ShoppingListItem addItem(
            @PathVariable String householdId,
            @PathVariable String listId,
            @RequestBody AddItemRequest request
    ) {
        return shoppingListService.addItem(
                householdId,
                listId,
                request.itemId(),
                request.name(),
                request.categoryId(),
                request.categoryName(),
                request.quantity(),
                request.notes()
        );
    }

    @PutMapping("/{listId}/items/{itemId}")
    public ShoppingListItem upsertItem(
            @PathVariable String householdId,
            @PathVariable String listId,
            @PathVariable String itemId,
            @RequestBody(required = false) UpsertItemRequest request
    ) {
        return shoppingListService.upsertItem(
                householdId,
                listId,
                itemId,
                request != null ? request.name() : null,
                request != null ? request.categoryId() : null,
                request != null ? request.categoryName() : null,
                request != null ? request.quantity() : null,
                request != null ? request.notes() : null
        );
    }

    @PutMapping("/{listId}/items/{itemId}/purchased")
    public PurchaseUpdateResult setPurchased(
            @PathVariable String householdId,
            @PathVariable String listId,
            @PathVariable String itemId,
            @RequestBody SetPurchasedRequest request
    ) {
        return shoppingListService.setPurchased(
                householdId,
                listId,
                itemId,
                request.resolvedPurchased(),
                request.itemName()
        );
    }

    @DeleteMapping("/{listId}/items/{itemId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeItem(
            @PathVariable String householdId,
            @PathVariable String listId,
            @PathVariable String itemId
    ) {
        shoppingListService.removeItem(householdId, listId, itemId);
    }

    @PostMapping("/{listId}/complete")
    public ShoppingList complete(
            @PathVariable String householdId,
            @PathVariable String listId,
            @RequestBody(required = false) CompleteListRequest request
    ) {
        boolean clearFlags = request == null || request.clearReplenishmentFlags() == null || request.clearReplenishmentFlags();
        boolean addStaples = request != null && Boolean.TRUE.equals(request.addPurchasedAsStaples());
        return shoppingListService.completeList(householdId, listId, clearFlags, addStaples);
    }

    @PostMapping("/{listId}/clone")
    @ResponseStatus(HttpStatus.CREATED)
    public ShoppingList cloneList(
            @PathVariable String householdId,
            @PathVariable String listId,
            @RequestBody(required = false) CloneListRequest request
    ) {
        return shoppingListService.cloneList(
                householdId,
                listId,
                request != null ? request.name() : null
        );
    }
}
