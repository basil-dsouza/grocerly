package com.grocerly.pantry.application;

import com.grocerly.pantry.domain.PantryEntry;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface PantryRepository {
    List<PantryEntry> findAll(String householdId);

    Optional<PantryEntry> findById(String householdId, String itemId);

    void save(String householdId, PantryEntry entry);

    void updateFlags(String householdId, String itemId, boolean isRequiredForPurchase, String notes, Instant updatedAt);

    void delete(String householdId, String itemId);
}
