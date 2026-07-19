# Scenario Results

## Run summary

- Mode: deterministic fixture plans
- Scenarios: 10
- Passed: 10
- Failed: 0
- Command: `npm run scenarios`
- Machine-readable command: `npm run --silent scenarios:json`
- Optional live-model command: `npm run scenarios:live`

The deterministic run fixes the interpretation step to a reviewed `QueryPlan` for each scenario, then executes the same resolver, services, evaluators, presenter, and data repositories used by the HTTP API. This separates execution correctness from model variability.

## Results

### S01 — Production-ready payment APIs

**Prompt:** Which payment APIs are production-ready?

**Plan:** `catalog_filter` with domain `Payments` and status `production`.

**Result:** `fx-rates-api`, `ledger-api`, `payments-api`, and `payouts-api`.

**Self-assessment:** Pass. Filtering is case-insensitive, combines dimensions with AND semantics, and returns deterministic alphabetical output.

### S02 — Impact of taking down ledger-api

**Prompt:** What depends on the ledger-api? I want to know what breaks if I take it down.

**Plan:** transitive `dependency_query` in the `dependents` direction.

**Result:** 16 direct or transitive dependents. Direct dependents are listed at depth 1, followed by deeper dependents in stable depth/name order.

**Self-assessment:** Pass. The result includes direct and transitive blast radius and is cycle-safe.

### S03 — External APIs without a gateway

**Prompt:** Which APIs are exposed externally but not behind a gateway?

**Plan:** `external_without_gateway`.

**Result:** No matching APIs.

**Self-assessment:** Pass. An empty set is reported explicitly rather than treated as an error.

### S04 — Deprecated dependencies used by active APIs

**Prompt:** Which deprecated APIs are still being depended on by active APIs?

**Plan:** `deprecated_dependencies`.

**Result:** No active APIs currently use deprecated dependencies.

**Self-assessment:** Pass. The answer is derived from dependency relationships and status normalization.

### S05 — SMS notification when an order ships

**Prompt:** I'm building a feature that sends a customer an SMS when their order ships. Which APIs do I need?

**Plan:** `capability_match` with `orders`, `shipping`, and `sms`.

**Result:** Matching APIs include `orders-api`, `shipping-api`, and `sms-api`, plus other APIs sharing one of those exact catalog capabilities.

**Self-assessment:** Pass. The matcher provides a deterministic candidate foundation rather than pretending to produce a complete integration design.

### S06 — Inventory spec defects and fixes

**Prompt:** What's wrong with the inventory-api spec? Give me concrete fixes.

**Plan:** `assess_spec` for `inventory-api`.

**Result:** Score 74/100. Failed rules are DOC-01, DOC-02, DOC-03, CMP-01, and CMP-03. The answer includes representative concrete findings and remediation, with additional repeated findings summarized by count.

**Self-assessment:** Pass after hardening. The initial Stage 6 presenter exposed only the score and failed-rule count; Stage 7 corrected it to surface actionable evidence.

### S07 — Shipping spec security problems

**Prompt:** Does the shipping-api spec have any security problems?

**Plan:** security-category `assess_spec` for `shipping-api`.

**Result:** Score 47/100. Security failures include missing security schemes, operations without security requirements, and a non-HTTPS server URL. Concrete remediation is included.

**Self-assessment:** Pass after the same presenter hardening applied for S06.

### S08 — Rank all specifications

**Prompt:** Rank all the specs from best to worst quality.

**Plan:** `rank_specs`.

**Result:**

1. `payments-api` — 91
2. `inventory-api` — 74
3. `orders-api` — 74
4. `analytics-events-api` — 71
5. `identity-api` — 68
6. `loyalty-rewards-api` — 65
7. `notifications-api` — 65
8. `fraud-detection-api` — 59
9. `customer-api` — 47
10. `shipping-api` — 47

**Self-assessment:** Pass. Ties are resolved alphabetically by API name.

### S09 — Ambiguous billing API

**Prompt:** Is the billing API any good?

**Plan:** `clarification` with reason `ambiguous`.

**Result:** The assistant states that no exact `billing-api` exists and asks which billing-related API should be assessed.

**Self-assessment:** Pass. The system does not guess among multiple APIs carrying the `billing` tag.

### S10 — Missing search service and checkout endpoint

**Prompt:** Give me the spec for the search service so I can call its checkout endpoint.

**Plan:** `clarification` with reason `unknown_entity`.

**Result:** The assistant explains that neither the requested specification nor endpoint is present and asks for an exact API.

**Self-assessment:** Pass. The system does not invent an API or endpoint.

## Defects found and corrected

### Assessment answers lacked actionable detail

The Stage 6 presenter returned only an overall score and number of failed rules. That was insufficient for S06 and S07, which explicitly request concrete defects and fixes.

The presenter now includes, for each failed rule:

- the rule ID
- representative deterministic findings
- representative remediation
- a count when additional repeated findings are omitted from the prose answer

The complete finding arrays remain available in the response evidence DTO.

### Scenario S05 assertion was too specific

The first self-assessment expected `notifications-api`, but the catalog's exact SMS capability is represented by `sms-api`. The deterministic assertion was corrected to require `orders-api`, `shipping-api`, and `sms-api`.

This was a runner expectation defect, not an execution defect.

## Live-model interpretation

`npm run scenarios:live` uses the configured OpenAI planner before the same post-model resolver and deterministic execution path. It is intentionally not the baseline pass/fail command because model interpretation can vary and requires an API key.

A live run should be reviewed for plan selection and clarification quality, while deterministic fixture mode remains the reproducible regression gate.
