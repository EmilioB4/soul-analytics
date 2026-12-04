# WFS pricing recommendations — first release

This is a recommendation-only preview. It has no live price-update endpoint, no repricer enrollment and no price-publishing cron. The only Walmart pricing request is POST /v3/price/getPricingInsights, a documented read operation. Historical sales/fees are unchanged.

## Setup
1. Keep the existing WFS inventory sync configured.
2. Run supabase/walmart_repricing.sql after the existing WFS inventory setup.
3. Ensure the connected Walmart API key can read Pricing Insights.
4. Open Walmart → Repricing, select a SKU and confirm its costs and pricing limits.
5. Check Walmart pricing. Optionally watch the selected SKU or rotate across configured SKUs while the page is visible. There are no background checks after the page closes.

## Cost and data checks
The floor protects minimum dollar profit, margin AND ROI. The fee model uses entered SKU category referral percentage/minimum, base WFS fulfillment, storage allowance, inbound shipping, prep, other costs and a fee cushion. The current calculator’s $1 WFS surcharge below $10 is included. Base fulfillment is not blindly copied from older price-dependent estimates. Confirm every value, including zeros. This is a planning estimate, not settled accounting profit.

Costs expire after 30 days, WFS snapshots after 24 hours, and pricing snapshots after 15 minutes. Missing data, non-new condition, no available stock, incomparable buyer shipping, promotions/incentives, existing native repricer strategies and conflicting price/change limits produce Hold. Snapshot retrieval time is not a promise about Walmart's underlying data latency.

## Competitive, patient and event strategies
Competitive suggestions move toward the Buy Box within the profit floor, ceiling and maximum step. Matching the Buy Box does not trigger another undercut. Below-floor competition is not chased.

Patient mode can preserve a premium or suggest a bounded premium over the Buy Box. Event mode applies that choice only within your entered window (e.g. Q4 or a movie release). Event dates are user-entered context, not a claim that future demand will increase. Reported aging stock or more than 60 days of supply pauses premium recommendations. Own imported 30-calendar-day units and Walmart days-of-supply are visible as context, not a forecast.

Competitor stock counts and sellout dates are **unknown**. Pricing Insights inventoryCount is the seller's inventory. Buy Box events can provide seller/offer information, but the documented payload does not expose competitors' available unit counts. This release does not guess those counts, perform cart probes, scrape behind restrictions, or promise that the lowest seller will sell out.

## Scope and limits
Rules and snapshots are owner-scoped; only the server can write them. Rule edits use a version check. Account-wide database throttling permits at most one provider check every 32 seconds; visible-page monitoring waits 45 seconds per SKU. Large catalogs may have expired benchmarks and will hold until refreshed. The preview refuses truncated catalogs at 2,000 records per source. API failures preserve prior snapshots; stale data still expires in the browser.

Recent rule changes and pricing checks include the recommendation recorded at that check. Future automation requires a separately reviewed publishing workflow, per-SKU opt-in, a global stop switch, stronger monitoring, promotion/incentive checks and controlled live validation. Do not interpret a recommendation as permission to turn on live price writes.

Official sources:
- [Pricing Insights request/response](https://developer.walmart.com/us-marketplace/docs/get-pricing-insights)
- [Repricer overview](https://developer.walmart.com/global-marketplace/docs/repricer-api-overview)
- [Buy Box event fields](https://developer.walmart.com/us-marketplace/docs/buy-box-changed-event)
- [Walmart API limits](https://developer.walmart.com/us-marketplace/docs/rate-limiting)
