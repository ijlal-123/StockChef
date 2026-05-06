# Waste Management Plan v1-Revised

## Summary
Build Waste Management as an enhancement to the existing Inventory workflow. The module covers both expiry-risk prevention and actual waste recording. Expiry risk identifies products or batches likely to become waste, while waste logging records items that were expired, spoiled, damaged, returned, overproduced, or discarded.

## Key Changes
- Add shared expiry/waste utilities to calculate batch status, days until expiry, earliest risky batch, at-risk quantity/value, FEFO recommendations, and suggested action urgency.
- Treat a product as perishable when it has at least one batch with a valid expiry date and quantity above `0`.
- Use default thresholds:
  - expired: before today
  - expires today: `0` days
  - near expiry: `1-7` days
  - watchlist: `8-30` days
- Add Inventory controls:
  - summary cards for expired batches, near-expiry batches, watchlist batches, at-risk quantity, and at-risk cost
  - expiry status filter and expiry-aware sorting
  - product-row expiry badges and earliest expiry display
  - expandable batch details with batch number, expiry date, quantity, cost value, and status
- Add a Waste Log feature:
  - record actual waste for a product or batch
  - reasons: `expired`, `spoiled`, `damaged`, `returned`, `overproduction`, `other`
  - store quantity wasted, estimated cost loss, date, user, and optional note
- Add Waste Actions:
  - draft discount suggestion based on urgency
  - draft deal/bundle suggestion for near-expiry stock
  - FEFO recommendation: First Expired, First Out
  - deterministic recipe/substitution suggestions based on product/category text
- Add waste analytics to Reports:
  - total waste records
  - total wasted quantity
  - total estimated loss
  - top wasted products
  - waste by reason
  - waste trend over time

## Interface / Data Additions
- Add domain types:
  - `ExpiryStatus`
  - `ExpiryRiskSummary`
  - `WasteReductionSuggestion`
  - `WasteReason`
  - `WasteRecord`
- Add a persisted `waste_records` Supabase table.
- Keep `product_batches` as the source for expiry tracking.
- Add optional `initialData` props for `DiscountModal` and `DealModal` so suggested discounts/deals open as reviewed drafts.
- Update Header notifications to include urgent expiry alerts alongside low-stock alerts.

## Role Rules
- Cashier can view expiry and waste-risk information only.
- Manager can record waste, draft discounts/deals, and view waste analytics.
- Admin can perform all manager actions and can correct/delete waste records if later exposed in the UI.

## Test Plan
- Unit test expiry utility logic for expired, same-day, near-expiry, watchlist, healthy, zero quantity, missing/invalid expiry, earliest batch selection, and at-risk value.
- Test waste records for valid creation, quantity validation, estimated loss, reason, user, date, and note.
- Manual checks:
  - Inventory shows expiry/waste cards and filters
  - product table still works
  - expandable batch details display correctly
  - Record Waste modal works
  - Draft Discount and Draft Deal open with prefilled values
  - Reports show waste analytics and CSV export
  - Header notifications include expiry alerts

## Assumptions
- Near expiry means within 7 calendar days.
- Watchlist means within 30 calendar days.
- Waste tracking records product-level waste and batch-level waste when batch data exists.
- Recording waste reduces product stock and selected batch quantity.
- Checkout stock deduction remains product-level for now.
- Batch-level checkout deduction is a future improvement.
- Recipe/substitution suggestions are deterministic local rules in v1.
- Auto-creation of discounts/deals is out of scope; staff must review and save drafts.
