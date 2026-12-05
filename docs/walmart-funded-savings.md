# Walmart funded savings and seller shipping

## Funded savings

The settlement label `Total Walmart Funded Savings` is recognized explicitly. Walmart uses the Payments Report for funded savings and identifies price-incentive orders through `Total Walmart Funded Savings Program = Pricing Incentives`. The older parser left this amount type unknown, withholding profit.

Read-time reconciliation applies to existing imported rows, without changing stored reports or requiring a re-import. Each credit is matched to a unique purchase order, line and SKU:

- If validated order-time funding already restores the original seller price, the settlement credit confirms it and is not counted again.
- Without order-time metadata, matched settlement product price plus funding must equal recorded seller revenue to establish that funding is included.
- If settlement product price equals recorded revenue, the separate savings credit is included once as a signed credit against deductions.
- Explicitly identified commission/referral savings remain signed fee credits.
- Conflicting amounts, ambiguous/missing matches and funding reversals needing refund reconciliation remain reviewable. No current catalog price is used to infer historical funding.

For example, $159.99 product price plus $20 funding equals $179.99 seller revenue. If SOUL already records $179.99, adding another $20 would overstate profit. If it records only $159.99, the separately posted credit contributes $20 once. Tax, transfers and gross payout totals are not added as revenue.

The same reconciliation runs in Walmart Overview, Combined Analytics and daily summaries. Product-history contributions use those reconciled fee inputs too. Original raw reports remain available for audit.

Sources checked December 4, 2026:
- https://marketplacelearn.walmart.com/guides/Taxes%20%26%20payments/Payments/Payment-statements-and-transactions
- https://marketplacelearn.walmart.com/guides/Growth%2520opportunities/Price%2520Incentives/walmart-funded-incentives-manage-item-enrollment

## SF and WFS history

Sale-price history has an explicit SF/WFS fulfillment column. SF rows accept the allocated label cost for that sale line, not a per-unit cost. For a shared package, split the charge across the relevant SF lines instead of entering the whole label repeatedly. A genuine free label is recorded as $0; blank means missing.

The owner-authenticated label endpoint verifies the saved sale is SF and writes a stable `soul-sf-label:<encoded order>:<encoded line>` entry into the existing Walmart fee table. Editing replaces the same entry. The stable ID recovers exact line attribution without changing the database schema. Foreign owner IDs are ignored, WFS entries are rejected, and imported matching shipping labels cannot be manually charged again. A later posted carrier label replaces the manual entry in reporting rather than duplicating it. Saved manual values remain in storage for audit.

SF estimates include category referral fees and actual shipping labels, excluding WFS fulfillment, storage, inbound and prep estimates. Missing SF label costs are explicitly flagged; estimates exclude those unknown costs. WFS rows show fulfillment covered by WFS fees. Shared imported SF labels may be allocated by units for product contributions, with the allocation identified in history.

Select **All** fulfillment for one SF + WFS overview P&L. Combined Analytics and daily summaries consume the same signed label expenses. No migration is required.

## Clearing an old order-pricing review

The original order can have `pricing.status = review` because its incentive fields were absent or ambiguous at import time. A later, uniquely matched settlement can resolve that uncertainty. If settlement product price plus funded savings equals the recorded seller revenue, funding is already included. If settlement product price equals recorded revenue, the separately posted savings are a credit. Those exact arithmetic proofs can now clear the old review gate for that order/line/SKU only.

The derived settlement rows carry the reconciliation proof; a matching credit from another order cannot clear a review. Reversals, conflicting validated funding and missing settlement evidence remain unresolved. Original order and report data are not overwritten. Daily order history displays **Funding verified in settlement** rather than a stale mismatch warning for resolved rows. This applies to existing imports without a migration or resync.
