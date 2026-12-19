package com.grocerly.store.infrastructure;

import com.grocerly.store.application.StoreService;
import com.grocerly.store.domain.AisleMapping;
import com.grocerly.store.domain.Store;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
public class StoreController {

    private final StoreService storeService;

    public StoreController(StoreService storeService) {
        this.storeService = storeService;
    }

    public record AisleMappingRequest(
            String aisleLabel,
            Integer sortOrder,
            Boolean excluded,
            Boolean isExcluded
    ) {
        AisleMapping toDomain() {
            boolean excl = Boolean.TRUE.equals(isExcluded) || Boolean.TRUE.equals(excluded);
            return new AisleMapping(aisleLabel != null ? aisleLabel : "", sortOrder != null ? sortOrder : 0, excl);
        }
    }

    public record CreateStoreRequest(
            @NotBlank String name,
            boolean isPublic,
            Map<String, AisleMappingRequest> aisleDirectory
    ) {
    }

    public record UpdateStoreRequest(
            String name,
            Boolean isPublic,
            Map<String, AisleMappingRequest> aisleDirectory
    ) {
    }

    @GetMapping("/api/stores")
    public List<Store> listAccessible() {
        return storeService.listAccessibleStores();
    }

    @PostMapping("/api/stores")
    @ResponseStatus(HttpStatus.CREATED)
    public Store create(@Valid @RequestBody CreateStoreRequest request) {
        return storeService.createStore(
                request.name(),
                request.isPublic(),
                toDomainMap(request.aisleDirectory())
        );
    }

    @GetMapping("/api/stores/{storeId}")
    public Store get(@PathVariable String storeId) {
        return storeService.getStore(storeId);
    }

    @PutMapping("/api/stores/{storeId}")
    public Store update(@PathVariable String storeId, @Valid @RequestBody UpdateStoreRequest request) {
        return storeService.updateStore(
                storeId,
                request.name(),
                request.isPublic(),
                request.aisleDirectory() != null ? toDomainMap(request.aisleDirectory()) : null
        );
    }

    @DeleteMapping("/api/stores/{storeId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String storeId) {
        storeService.deleteStore(storeId);
    }

    @GetMapping("/api/households/{householdId}/stores")
    public List<Store> listHouseholdStores(@PathVariable String householdId) {
        return storeService.listHouseholdStores(householdId);
    }

    @PostMapping("/api/households/{householdId}/stores/{storeId}/attach")
    public Store attach(@PathVariable String householdId, @PathVariable String storeId) {
        return storeService.attachStoreToHousehold(householdId, storeId);
    }

    @DeleteMapping("/api/households/{householdId}/stores/{storeId}/attach")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void detach(@PathVariable String householdId, @PathVariable String storeId) {
        storeService.detachStoreFromHousehold(householdId, storeId);
    }

    private Map<String, AisleMapping> toDomainMap(Map<String, AisleMappingRequest> raw) {
        Map<String, AisleMapping> result = new LinkedHashMap<>();
        if (raw != null) {
            raw.forEach((k, v) -> {
                if (v != null) {
                    result.put(k, v.toDomain());
                }
            });
        }
        return result;
    }
}
