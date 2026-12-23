Feature: Bootstrap compatibility
  Scenario: The public entry point exposes the composition API
    Given the public entry point of better-billing
    When it is imported
    Then it exports the composition API only
