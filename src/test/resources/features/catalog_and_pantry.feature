Feature: Catalog Soft-Delete and Pantry Synchronization

  Background:
    Given the emulator is reset and seeded

  Scenario: Soft-deleting a catalog item hides it by default while preserving archived list history
    Given I am signed in as "usr-bob"
    When I send DELETE "/api/households/hh-home/catalog/itm-apples"
    Then the response status is 204
    When I send GET "/api/households/hh-home/catalog"
    Then the response status is 200
    And the JSON array does not contain itemId "itm-apples"
    When I send GET "/api/households/hh-home/catalog?includeDeleted=true"
    Then the response status is 200
    And the JSON array contains itemId "itm-apples" with "isDeleted" true
    When I send GET "/api/households/hh-home/shopping-lists/lst-last-week"
    Then the response status is 200
    And the list contains item "itm-apples"

  Scenario: Removing a pantry staple leaves the catalog item intact
    Given I am signed in as "usr-bob"
    When I send DELETE "/api/households/hh-home/pantry/itm-pasta"
    Then the response status is 204
    When I send GET "/api/households/hh-home/pantry"
    Then the response status is 200
    And the JSON array does not contain itemId "itm-pasta"
    When I send GET "/api/households/hh-home/catalog"
    Then the response status is 200
    And the JSON array contains itemId "itm-pasta"

  Scenario: Adding a staple inline creates a catalog item and adds it to pantry
    Given I am signed in as "usr-bob"
    When I send POST "/api/households/hh-home/pantry" with body:
      """
      {"name":"Tahini","categoryName":"Pantry","notes":"Jar","requiredForPurchase":true}
      """
    Then the response status is 201
    And the JSON field "name" equals "Tahini"
    And the JSON field "isRequiredForPurchase" is true
    When I send GET "/api/households/hh-home/catalog"
    Then the response status is 200
    And the JSON array contains item named "Tahini"

  Scenario: Bulk pushing flagged pantry items skips duplicates already on the active list
    Given I am signed in as "usr-bob"
    When I send POST "/api/households/hh-home/pantry/push-flagged" with body:
      """
      {"listId":"lst-weekly-shop"}
      """
    Then the response status is 200
    # Seeded flagged staples are milk (already on list), eggs (missing), coffee (missing)
    And the JSON field "addedCount" is 2
    And the JSON field "skippedCount" is 1

  Scenario: Completing a shopping list clears replenishment flags and optionally adds purchased items as staples
    Given I am signed in as "usr-bob"
    When I tick item "itm-milk" on list "lst-weekly-shop" as purchased true
    Then the response status is 200
    When I tick item "itm-bananas" on list "lst-weekly-shop" as purchased true
    Then the response status is 200
    When I send POST "/api/households/hh-home/shopping-lists/lst-weekly-shop/complete" with body:
      """
      {"clearReplenishmentFlags":true,"addPurchasedAsStaples":true}
      """
    Then the response status is 200
    And the JSON field "status" equals "ARCHIVED"
    When I send GET "/api/households/hh-home/pantry"
    Then the response status is 200
    And pantry item "itm-milk" has "isRequiredForPurchase" false
    And pantry item "itm-eggs" has "isRequiredForPurchase" true
    And the JSON array contains itemId "itm-bananas"
