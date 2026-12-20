Feature: Bootstrap compatibility
  Scenario: The public entry point loads without exports
    Given the public entry point of better-billing
    When it is imported
    Then it exports nothing
