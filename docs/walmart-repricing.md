# Guarded WFS repricing pilot

SOUL supports recommendations plus an explicitly approved automatic execution pilot. Deployment execution defaults to **off**. No installation, migration, test or PR enables real price changes by itself.

## Setup and controlled rollout
1. Keep the existing WFS inventory sync configured and current.
2. Run `supabase/walmart_repricing.sql`, then `supabase/walmart_repricing_automation.sql`. Existing Walmart product-cost, fee-profile, WFS, profiles, Supabase Vault, pg_net and pg_cron setup is required.
3. Ensure the connected Walmart API key can read Pricing Insights and, for execution, update item pricing.
4. Configure `PAYOUT_APP_URL`, `CRON_SECRET` (16+ characters), and optional existing `VERCEL_AUTOMATION_BYPASS_SECRET`. These use the same trusted-origin configuration as other SOUL background jobs.
5. Keep `WALMART_REPRICING_MODE` unset or `off` until review is complete. Use `sandbox` for a controlled Walmart Dynamic Sandbox check, then consider `live` only after validating the expected SKU, request/response and readback. Sandbox requests use `WM_SANDBOX: v2`; approvals are bound to their mode, so changing deployment mode does not promote a sandbox approval into a live one.
6. Open Walmart → Repricing, save confirmed per-SKU costs and strategy, check pricing, then Review automatic limits. Enable only after reviewing the exact fixed range and checking the per-SKU approval box. Approvals last at most seven days and never outlive cost confirmation.

The recommendation endpoint only retrieves pricing data. A separate secret-protected cron worker is the only code path that can send a price update. Automatic pilots require server configuration and per-SKU approval. No production settings, migration or real Walmart price was changed while developing this feature.

## Cost and price checks
The floor protects minimum dollar profit, margin AND ROI. The fee model uses entered SKU category referral percentage/minimum, base WFS fulfillment, storage allowance, inbound shipping, prep, other costs and a fee cushion. The $1 WFS surcharge below $10 is included. Base fulfillment is not blindly copied from older price-dependent estimates. Confirm every value, including zeros. These are planning estimates; unknown fees, changed fee schedules, refunds and outside costs can still affect realized profit.

Costs expire after 30 days, WFS snapshots after 24 hours, and recommendation snapshots after 15 minutes. Missing data, non-new condition, no available stock, incomparable buyer shipping, promotions/incentives, existing native repricer strategies and conflicting limits produce Hold. The automatic worker retrieves fresh Pricing Insights before each possible change. Retrieval time is not a guarantee about Walmart's own source-data latency.

Adaptive mode is the default. It can favor a premium when your reported supply is at most 14 days, at least 10 units were imported in the last 30 calendar days, no aging stock is reported, and the observed Buy Box rose at least 1% across a 30-minute baseline. Otherwise it uses competitive rules. A falling benchmark cancels the rising signal; this is a rule-based observation, not a demand forecast.

Competitive mode matches the Buy Box within the approved profit and price limits. It does not continuously undercut by a penny. Matching the Buy Box does not trigger another reduction, and below-floor competitors are not chased.

## Patient and event strategies
Patient mode can preserve or suggest a bounded premium. Event mode applies that choice only within an entered window such as Q4 or a movie release. Dates are user-entered context, not evidence of future demand. Missing age/supply data, aging stock or more than 60 reported days of supply pauses premiums. Own imported 30-calendar-day units and Walmart days-of-supply are context, not a sell-through forecast.

Competitor stock counts and sellout dates are **unknown**. Pricing Insights `inventoryCount` is the seller's inventory. The documented Buy Box event payload can identify sellers/offers, but does not expose competitors' available unit counts. SOUL never invents those counts or predicts that the lowest seller is about to sell out.

## Automatic execution guardrails
- The fixed approved range is derived from the current seller price, cost floor, min/max prices and maximum change percentage. It never expands after repeated updates. No cumulative price ratcheting is permitted.
- Owner-scoped leases, a versioned cost rule and saved cost-source snapshot are rechecked atomically before publishing. Source changes or outside price edits prevent new changes. One due SKU per owner and at most two owners are claimed per minute; catalogs rotate and are not instant.
- Each SKU has at least 30 minutes between accepted changes. The only write is a BASE USD price for the exact saved SKU; promotional fields and native repricer enrollment are never changed.
- A durable prepared marker is saved before sending a request. A crash, timeout, malformed acknowledgment or unknown outcome pauses that SKU; requests are never blindly retried.
- HTTP acknowledgment is recorded as pending, not verified. A later fresh Pricing Insights check must reflect the requested price. While pending, no second price update is sent. A result not confirmed after 15 minutes becomes uncertain and stops automation.
- After checking Seller Center, the owner can request a fresh read and clear an old pending/uncertain outcome after 15 minutes. This leaves automation stopped; resuming requires a separate approval.
- Stop this SKU and Stop all my automation prevent future reservations. A request already in flight may still finish at Walmart. Deployment mode `off` prevents all worker writes. Rule changes and expired approvals also prevent execution.
- Never enable another pricing tool for the same SKU at the same time. A detected external price edit pauses the pilot.

## Audit and data scope
Rules, snapshots, approvals and history belong to the signed-in owner; private tables/RPCs are server-only. Recent history records rule edits, pricing checks, prepared requests, accepted requests, verification, stops and reviews. Historical sales and actual fees are not rewritten.

The catalog preview refuses truncated sources at 2,000 records. Pricing reads share a 32-second account gate. Visible-page watch waits 45 seconds per SKU and pauses during edits; background automation is independent of that watch.

## Validation
Automated tests use synthetic owners and mocked provider transport. No test sends a real price change. Pure-model properties, SQL state transitions, owner/cron authorization and worker failure paths are covered. A controlled provider sandbox check and a small live pilot remain necessary before expanding actual execution. Automated checks cannot guarantee Buy Box wins, future demand or profitability against unrecorded costs.

Official references:
- [Pricing Insights](https://developer.walmart.com/us-marketplace/docs/get-pricing-insights)
- [Single-item price API](https://developer.walmart.com/us-marketplace/reference/updateprice)
- [Dynamic Sandbox](https://developer.walmart.com/us-marketplace/docs/dynamic-sandbox)
- [Buy Box event fields](https://developer.walmart.com/us-marketplace/docs/buy-box-changed-event)
- [API request limits](https://developer.walmart.com/us-marketplace/docs/rate-limiting)

## Automatic cost lookup and profit calculator

The repricing calculator reads the selected owner's saved SKU and recent imported settlement history. It fills only blank costs; existing rules, saved allowances, explicit zeros and edited values are preserved. A successful lookup is not a cost confirmation and never enables automatic pricing. Review and save the rule separately.

Fulfillment estimates require an exact SKU, order and line match to WFS sales, with matching charged quantity (or a single-unit sale when quantity is omitted). Only positive fulfillment charges on sales at $10/unit or above are used, avoiding ambiguity around the low-price surcharge. The largest matched per-unit rate in the last 90 days is offered as an estimate, not a guaranteed future quote. Credits, returns, pooled storage charges, partial history and ambiguous quantities are not used. The lookup reads imported data; refresh/import settlement reports through the existing finance workflow to make newer charges available.

Storage needs packaged measurements and holding time. The calculator accepts the official WFS Storage CSV, matches the exact seller SKU, reads Length (in), Width (in), Height (in), Weight (lb), and rejects conflicting rows. Manual packaged measurements are also supported. Applying calculated fees intentionally replaces the fulfillment/storage draft values; saving preserves the resulting allowances in the existing rule. The source CSV is parsed locally and is not uploaded or retained. No new database migration is required.

Estimates use the existing published WFS fulfillment schedule and include dimensional weight, oversize, apparel and hazmat adjustments. The under-$10 surcharge is excluded from the saved base and added once at the modeled sale price. Storage is projected using 30-day periods, a selected start month and initial inventory age: standard $0.75/cu ft/month, peak +$1.50 after 30 days, $2.25 at 366–450 days and $7.50 after 450 days. These are planning assumptions, not actual billed storage. The initial age is a user scenario and is not inferred from available quantity.

The receipt displays referral, fulfillment, storage, inbound, prep, other costs, product cost and safety reserve separately, with per-unit profit, quantity profit, ROI, margin and break-even sale price. Missing costs suppress complete profit; they never silently become zero. Quantity represents repeated per-unit WFS sales, not a multi-item shipment discount. The safety cushion is a planning reserve rather than an actual Walmart fee. Price/quantity changes affect only this scenario, not listings or historical analytics.

Sources checked December 4, 2026:
- https://marketplacelearn.walmart.com/guides/Walmart%20Fulfillment%20Services%20(WFS)/WFS%20basics/WFS-fees
- https://marketplacelearn.walmart.com/guides/Walmart%20Fulfillment%20Services%20(WFS)/WFS%20basics/wfs-reports-storage-report-overview

Walmart's public Items API does not guarantee the fulfillment-center measured package dimensions or a ready per-SKU fulfillment/storage quote. This feature does not invent a fee endpoint or scrape retail dimensions as packaged measurements. Without matched charges, a saved allowance or packaged measurements, the corresponding cost remains missing.

## Price-change Discord alerts

Install `supabase/walmart_repricing_alerts.sql` after the base repricing and automation SQL, then deploy the alert UI/API/worker together. The migration sends nothing and enables no accounts. On WFS Repricing, expand **Discord price-change alerts**, choose your saved Walmart sale webhook or paste a separate Discord webhook, enable alerts and save. Destinations use the existing `TIKTOK_TOKEN_ENCRYPTION_KEY`. Delivery runs through the existing repricing minute scheduler; check that its trusted URL and `CRON_SECRET` are configured. No additional scheduler is required.

Only future `automation_verified` history entries in **live** mode queue a notification, atomically with recording confirmation. The worker records the approved prior price and Walmart-read-back new price; suggestions, accepted-but-pending writes, uncertain writes, sandbox runs and outside/manual price edits do not announce a successful SOUL price change. The message uses the shared compact product name, matching Walmart photo lookup with an exact LEGO set fallback, SOUL logo, old price, new price and absolute/percentage change. A missing verified image does not block the alert.

The private outbox deduplicates by history event and claims one delivery at a time with an expiring lease. Explicit Discord rate limits retry up to five attempts. Timeouts, ambiguous server failures and stale in-flight sends become **uncertain** and are not automatically resent. Inspect Discord before any manual recovery. Updating settings cancels queued events; an already in-progress send may finish. Encrypted webhook tokens are never returned by the settings API. Existing accounts must explicitly opt in; there is no historical backfill.

## Cost-entry guidance

The cost form links delivery/storage fields directly to packaged-measurement estimates. Warehouse shipping has a shipment-bill/units calculator and an explicit no-inbound-cost action. Extra costs have an explicit **No other costs** action. Missing values remain unknown. Native browser “fill out this field” bubbles are replaced by named validation messages and focus on the missing field. Referral settings and the safety cushion live under an advanced disclosure.

## Walmart overview profit scope

Unclassified settlement activity now uses the same sale-date/fulfillment allocation scope as fee deductions. An unrelated historical or seller-fulfilled transaction no longer hides this week's WFS profit. Relevant unknown transactions still withhold profit and are listed under **Why profit needs review**, including their dates, amounts and identities. Combined analytics and daily summaries use the same scope. Null, blank and invalid product costs remain missing; only a saved numeric zero counts as a zero cost.
