Feature: Household Role-Based Access Control

  Background:
    Given the emulator is reset and seeded

  Scenario: Unauthenticated request to households API is rejected
    When an unauthenticated request is sent to GET "/api/households/hh-home"
    Then the response status is 401

  Scenario: Shopper can view and tick list items but cannot mutate catalog, pantry, list structure, or members
    Given I am signed in as "usr-charlie"
    When I send GET "/api/households/hh-home/shopping-lists/lst-weekly-shop"
    Then the response status is 200
    When I tick item "itm-bananas" on list "lst-weekly-shop" as purchased true
    Then the response status is 200
    And the JSON field "applied" is true
    When I send POST "/api/households/hh-home/catalog" with body:
      """
      {"name":"Unauthorized Item","categoryName":"Produce"}
      """
    Then the response status is 403
    When I send POST "/api/households/hh-home/pantry" with body:
      """
      {"itemId":"itm-bananas","requiredForPurchase":true}
      """
    Then the response status is 403
    When I send DELETE "/api/households/hh-home/shopping-lists/lst-weekly-shop/items/itm-bananas"
    Then the response status is 403
    When I send POST "/api/households/hh-home/stores/store-megamart/attach"
    Then the response status is 403
    When I send PATCH "/api/households/hh-home" with body:
      """
      {"name":"Hijacked Home"}
      """
    Then the response status is 403

  Scenario: Manager can operate lists, catalog, pantry, and stores but cannot administer household
    Given I am signed in as "usr-bob"
    When I send POST "/api/households/hh-home/catalog" with body:
      """
      {"name":"Oat Milk","categoryName":"Dairy","defaultNotes":"Barista blend"}
      """
    Then the response status is 201
    When I send POST "/api/households/hh-home/stores/store-megamart/attach"
    Then the response status is 200
    When I send PATCH "/api/households/hh-home" with body:
      """
      {"name":"Bob Home"}
      """
    Then the response status is 403
    When I send POST "/api/households/hh-home/members" with body:
      """
      {"email":"newbie@grocerly.local","role":"SHOPPER"}
      """
    Then the response status is 403
    When I send DELETE "/api/households/hh-home"
    Then the response status is 403

  Scenario: Admin can rename household and manage members
    Given I am signed in as "usr-alice"
    When I send PATCH "/api/households/hh-home" with body:
      """
      {"name":"Alice & Family"}
      """
    Then the response status is 200
    And the JSON field "name" equals "Alice & Family"
    When I send POST "/api/households/hh-home/members" with body:
      """
      {"email":"diana@grocerly.local","role":"SHOPPER"}
      """
    Then the response status is 201
    And the JSON field "members" contains a member with email "diana@grocerly.local"

  Scenario: Last remaining admin cannot be demoted
    Given I am signed in as "usr-alice"
    When I send PUT "/api/households/hh-home/members/usr-sam" with body:
      """
      {"role":"MANAGER"}
      """
    Then the response status is 200
    When I send PUT "/api/households/hh-home/members/usr-alice" with body:
      """
      {"role":"MANAGER"}
      """
    Then the response status is 409
    And the JSON field "code" equals "LAST_ADMIN"
