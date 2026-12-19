package com.grocerly.catalog.infrastructure;

import com.grocerly.catalog.application.CatalogService;
import com.grocerly.catalog.domain.HouseholdItem;
import com.grocerly.catalog.domain.ItemCategory;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/households/{householdId}")
public class CatalogController {

    private final CatalogService catalogService;

    public CatalogController(CatalogService catalogService) {
        this.catalogService = catalogService;
    }

    public record CatalogItemRequest(
            @NotBlank String name,
            String categoryId,
            String categoryName,
            String defaultNotes
    ) {
    }

    public record CategoryRequest(@NotBlank String name) {
    }

    @GetMapping("/catalog")
    public List<HouseholdItem> listItems(
            @PathVariable String householdId,
            @RequestParam(defaultValue = "false") boolean includeDeleted
    ) {
        return catalogService.listItems(householdId, includeDeleted);
    }

    @PostMapping("/catalog")
    @ResponseStatus(HttpStatus.CREATED)
    public HouseholdItem createItem(
            @PathVariable String householdId,
            @Valid @RequestBody CatalogItemRequest request
    ) {
        return catalogService.createItem(
                householdId,
                request.name(),
                request.categoryId(),
                request.categoryName(),
                request.defaultNotes()
        );
    }

    @PutMapping("/catalog/{itemId}")
    public HouseholdItem updateItem(
            @PathVariable String householdId,
            @PathVariable String itemId,
            @Valid @RequestBody CatalogItemRequest request
    ) {
        return catalogService.updateItem(
                householdId,
                itemId,
                request.name(),
                request.categoryId(),
                request.categoryName(),
                request.defaultNotes()
        );
    }

    @DeleteMapping("/catalog/{itemId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void softDeleteItem(
            @PathVariable String householdId,
            @PathVariable String itemId
    ) {
        catalogService.softDeleteItem(householdId, itemId);
    }

    @GetMapping("/categories")
    public List<ItemCategory> listCategories(@PathVariable String householdId) {
        return catalogService.listCategories(householdId);
    }

    @PostMapping("/categories")
    @ResponseStatus(HttpStatus.CREATED)
    public ItemCategory createCategory(
            @PathVariable String householdId,
            @Valid @RequestBody CategoryRequest request
    ) {
        return catalogService.createCategory(householdId, request.name());
    }

    @DeleteMapping("/categories/{categoryId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteCategory(
            @PathVariable String householdId,
            @PathVariable String categoryId
    ) {
        catalogService.deleteCategory(householdId, categoryId);
    }
}
