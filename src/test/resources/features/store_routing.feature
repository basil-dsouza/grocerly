Feature: Store Visibility, Attachment, and Incomplete-Data Routing Rules

  Background:
    Given the emulator is reset and seeded

  Scenario: FreshMart store layout enforces explicit exclusion vs incomplete unmapped categories
    Given I am signed in as "usr-charlie"
    When I send GET "/api/households/hh-home/shopping-lists/lst-weekly-shop"
    Then the response status is 200
    And target store "store-freshmart" maps category "Produce" to aisle "Aisle 1" excluded false
    And target store "store-freshmart" marks category "Butcher" as excluded true
    And target store "store-freshmart" leaves category "Frozen" unmapped
    And target store "store-freshmart" leaves category "Household" unmapped

  Scenario: Private store attached to household is shared with household members without becoming public
    Given I am signed in as "usr-bob"
    When I send GET "/api/stores"
    Then the response status is 200
    And the JSON array contains storeId "store-freshmart"
    And the JSON array contains storeId "store-corner-organic"
    And the JSON array contains storeId "store-megamart"
    When I send GET "/api/stores/store-corner-organic"
    Then the response status is 200
    And the JSON field "isPublic" is false
    And the JSON field "householdId" equals "hh-home"

  Scenario: Private store is isolated from non-members until attached to their household
    Given I am signed in as "usr-alice"
    When I send POST "/api/stores" with body:
      """
      {"name":"Alice Secret Deli","isPublic":false,"aisleDirectory":{"Deli":{"aisleLabel":"Counter","sortOrder":1,"isExcluded":false}}}
      """
    Then the response status is 201
    And I save JSON field "storeId" as "privateStoreId"
    Given I am signed in as "usr-bob"
    When I get saved store "privateStoreId"
    Then the response status is 403
    When I try to attach saved store "privateStoreId" to household "hh-home"
    Then the response status is 403
    Given I am signed in as "usr-alice"
    When I attach saved store "privateStoreId" to household "hh-home"
    Then the response status is 200
    And the JSON field "isPublic" is false
    And the JSON field "householdId" equals "hh-home"
    Given I am signed in as "usr-bob"
    When I get saved store "privateStoreId"
    Then the response status is 200
    When I detach saved store "privateStoreId" from household "hh-home"
    Then the response status is 204
    When I get saved store "privateStoreId"
    Then the response status is 403
