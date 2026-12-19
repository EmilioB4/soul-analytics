# Product costs before a sale

Open **Product costs** in the sidebar, choose a platform and enter its exact item identifier and COGS per unit. A completed sale is not required. eBay also has a COGS editor directly on every active listing, using seller SKU or `item:LISTING_ID` when the listing has no SKU.

Walmart, Amazon, eBay and TikTok save into their existing cost tables, so product costs are shared with their profit calculations and sale alerts. eBay uses only the connected seller account. TikTok requires an authorized shop and its SKU ID, not the product name or a different seller's shop. Existing TikTok FIFO batches retain priority over fixed costs.

For Whatnot, run `supabase/whatnot_product_costs.sql` once. Add the exact SKU or product ID supplied with the order. Generic auction titles are never used to guess which product sold. Multi-item orders require a known identifier and quantity on every line. Profit uses recorded net order earnings minus per-item COGS; unknown refunds/adjustments, missing costs or missing earnings leave profit unavailable. Existing stream COGS and stream PNL stay separate and are not subtracted a second time.

Costs are private to the signed-in owner, support deliberate zeroes and use dollars/cents. Saved SKU costs also recalculate imported historical activity. Missing fees, labels or outside expenses can still prevent complete profit even after COGS is entered. Costs saved before the sale are included in future alert discovery; already-delivered Discord messages are not retroactively rewritten. Amazon live sale checks still await its API connection.
