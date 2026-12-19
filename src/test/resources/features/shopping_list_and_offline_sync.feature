Feature: Shopping Lists and Offline-First Sync Conflict Handling

  Background:
    Given the emulator is reset and seeded

  Scenario: Creating a list with blank name defaults to household name and today's date, and adding item defaults quantity to 1
    Given I am signed in as "usr-bob"
    When I send POST "/api/households/hh-home/shopping-lists" with body:
      """
      {"name":"   "}
      """
    Then the response status is 201
    And the list name equals "Home" followed by today's date
    And I save JSON field "listId" as "newListId"
    When I add catalog item "itm-bananas" with no quantity to saved list "newListId"
    Then the response status is 201
    And the JSON field "quantity" equals "1"

  Scenario: Interactive POST prevents duplicate items on the same list
    Given I am signed in as "usr-bob"
    When I send POST "/api/households/hh-home/shopping-lists/lst-weekly-shop/items" with body:
      """
      {"itemId":"itm-bananas","quantity":"2"}
      """
    Then the response status is 409
    And the JSON field "code" equals "DUPLICATE_ITEM"

  Scenario: Removing an item from a shopping list does not remove it from catalog
    Given I am signed in as "usr-bob"
    When I send DELETE "/api/households/hh-home/shopping-lists/lst-weekly-shop/items/itm-bananas"
    Then the response status is 204
    When I send GET "/api/households/hh-home/shopping-lists/lst-weekly-shop"
    Then the response status is 200
    And the list does not contain item "itm-bananas"
    When I send GET "/api/households/hh-home/catalog"
    Then the response status is 200
    And the JSON array contains itemId "itm-bananas"

  Scenario: Concurrent offline tick and remote item add merge cleanly
    Given I am signed in as "usr-bob"
    When I send PUT "/api/households/hh-home/shopping-lists/lst-weekly-shop/items/itm-apples" with body:
      """
      {"quantity":"4"}
      """
    Then the response status is 200
    Given I am signed in as "usr-charlie"
    When I tick item "itm-bananas" on list "lst-weekly-shop" as purchased true
    Then the response status is 200
    And the JSON field "applied" is true
    When I send GET "/api/households/hh-home/shopping-lists/lst-weekly-shop"
    Then the response status is 200
    And list item "itm-bananas" has "isPurchased" true
    And list item "itm-apples" has "isPurchased" false

  Scenario: Stale offline tick on remotely removed item returns structured conflict notice
    Given I am signed in as "usr-bob"
    When I send DELETE "/api/households/hh-home/shopping-lists/lst-weekly-shop/items/itm-bananas"
    Then the response status is 204
    Given I am signed in as "usr-charlie"
    When I tick item "itm-bananas" on list "lst-weekly-shop" as purchased true
    Then the response status is 200
    And the JSON field "applied" is false
    And the conflict code is "ITEM_REMOVED_REMOTELY"
    And the conflict message is "Synced: 'Bananas' was removed by another member while you were offline"

  Scenario: Completing a list makes it read-only and cloning creates a fresh unticked active list
    Given I am signed in as "usr-bob"
    When I send POST "/api/households/hh-home/shopping-lists/lst-last-week/items" with body:
      """
      {"itemId":"itm-bananas","quantity":"1"}
      """
    Then the response status is 409
    And the JSON field "code" equals "LIST_ARCHIVED"
    When I send POST "/api/households/hh-home/shopping-lists/lst-last-week/clone" with body:
      """
      {"name":"Cloned Shop"}
      """
    Then the response status is 201
    And the JSON field "status" equals "ACTIVE"
    And the JSON field "name" equals "Cloned Shop"
    And all items in the response list are unticked
