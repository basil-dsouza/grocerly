package com.grocerly.pantry.infrastructure;

import com.grocerly.pantry.application.PantryService;
import com.grocerly.shoppinglist.ShoppingListPushApi;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/households/{householdId}/pantry")
public class PantryController {

    private final PantryService pantryService;

    public PantryController(PantryService pantryService) {
        this.pantryService = pantryService;
    }

    public record AddStapleRequest(
            String itemId,
            String name,
            String categoryId,
            String categoryName,
            String notes,
            Boolean requiredForPurchase,
            Boolean isRequiredForPurchase
    ) {
        boolean resolvedRequired() {
            return Boolean.TRUE.equals(isRequiredForPurchase) || Boolean.TRUE.equals(requiredForPurchase);
        }
    }

    public record UpdateStapleRequest(
            Boolean requiredForPurchase,
            Boolean isRequiredForPurchase,
            String notes
    ) {
        Boolean resolvedRequired() {
            return isRequiredForPurchase != null ? isRequiredForPurchase : requiredForPurchase;
        }
    }

    public record PushItemBody(@NotBlank String listId, String quantity) {
    }

    public record PushFlaggedBody(@NotBlank String listId) {
    }

    public record PushFlexibleBody(String targetListId, String listId, List<String> itemIds) {
        String resolvedListId() {
            if (targetListId != null && !targetListId.isBlank()) {
                return targetListId;
            }
            if (listId != null && !listId.isBlank()) {
                return listId;
            }
            throw new com.grocerly.shared.BadRequestException("targetListId (or listId) is required");
        }
    }

    @GetMapping
    public List<PantryService.PantryItemView> list(@PathVariable String householdId) {
        return pantryService.listPantry(householdId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PantryService.PantryItemView add(
            @PathVariable String householdId,
            @RequestBody AddStapleRequest request
    ) {
        return pantryService.addStaple(
                householdId,
                request.itemId(),
                request.name(),
                request.categoryId(),
                request.categoryName(),
                request.notes(),
                request.resolvedRequired()
        );
    }

    @PutMapping("/{itemId}")
    public PantryService.PantryItemView update(
            @PathVariable String householdId,
            @PathVariable String itemId,
            @RequestBody UpdateStapleRequest request
    ) {
        return pantryService.updateStaple(
                householdId,
                itemId,
                request.resolvedRequired(),
                request.notes()
        );
    }

    @DeleteMapping("/{itemId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(
            @PathVariable String householdId,
            @PathVariable String itemId
    ) {
        pantryService.removeStaple(householdId, itemId);
    }

    @PostMapping("/{itemId}/push")
    public ShoppingListPushApi.PushResult pushItem(
            @PathVariable String householdId,
            @PathVariable String itemId,
            @Valid @RequestBody PushItemBody body
    ) {
        return pantryService.pushItemToList(householdId, itemId, body.listId(), body.quantity());
    }

    @PostMapping("/push-flagged")
    public ShoppingListPushApi.PushResult pushFlagged(
            @PathVariable String householdId,
            @Valid @RequestBody PushFlaggedBody body
    ) {
        return pantryService.pushFlaggedItemsToList(householdId, body.listId());
    }

    @PostMapping("/push")
    public ShoppingListPushApi.PushResult push(
            @PathVariable String householdId,
            @RequestBody PushFlexibleBody body
    ) {
        String effectiveListId = body.resolvedListId();
        if (body.itemIds() == null || body.itemIds().isEmpty()) {
            return pantryService.pushFlaggedItemsToList(householdId, effectiveListId);
        }
        int added = 0;
        int skipped = 0;
        for (String itemId : body.itemIds()) {
            ShoppingListPushApi.PushResult res = pantryService.pushItemToList(householdId, itemId, effectiveListId, "1");
            added += res.addedCount();
            skipped += res.skippedCount();
        }
        return new ShoppingListPushApi.PushResult(added, skipped);
    }
}
