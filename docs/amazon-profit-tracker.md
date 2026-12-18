# Amazon profit tracker

Amazon has Overview, Orders & Profit, Inventory & COGS, and Setup sections in the SOUL sidebar. It follows the Walmart layout, with revenue and profit given equal weight and ROI beside margin. FBA and seller-fulfilled (FBM) activity can be viewed separately or together.

## Current release

The tracker, private data tables, product costs, seller shipping labels, report ingestion and Combined Analytics integration are included. **Amazon SP-API authorization and automatic order/finance/inventory syncing are not implemented in this release.** As requested, the connection is the next step. Screens show an awaiting-data state until records exist; no sample sales, assumed profit or connected status is fabricated.

Run `supabase/amazon_profit_tracker.sql` in the project's Supabase SQL Editor after the existing multiuser/account setup, then merge/deploy the application. Data is isolated by signed-in owner. No new Amazon secrets are needed to install these screens. Existing platform data and calculations are retained.

## Accounting

The tracker uses recorded financial activity and saved per-unit product costs, not a published flat fee percentage. Amazon transfers and deposits are not sales. Pass-through taxes are excluded from seller proceeds. Refunds do not automatically restore product costs: a refund alone does not establish that an item was returned in resellable condition. Missing costs, unknown financial activity and missing FBM label costs remain visible rather than silently becoming zero. Per-order costs use the order's full quantity. Margin and ROI use the same cost/sales coverage as profit.

Saved COGS are shared by seller SKU across FBA/FBM. Editing a cost recalculates imported historical activity for that SKU. Label costs apply to the selected seller-fulfilled transaction. Inventory value is available units times known saved unit cost, with coverage shown for stock lacking a cost. Imported inventory is a snapshot, not an automatic inventory tracker.

## Optional existing data

An optional report-import section in Setup can load US/USD Seller Central Date Range **Transaction** reports and supported inventory reports while API authorization is pending. It is not required for the future API connection. The import dialog explains the supported format, currency and limitations. Export transaction reports from Seller Central Payments reporting (often Reports Repository / Date Range Reports); navigation varies by account. This is a posted-activity PNL, not a guarantee that all recent orders have settled or that every outside business expense is included.

Imports are authenticated, validated and idempotent. They preserve existing financial history. Inventory uploads merge the supplied SKU/fulfillment rows; missing rows are not treated as zero stock. Reimporting the same report does not add its charges twice. Only USD is currently supported; currencies are not mixed or converted implicitly.

## Next step: Amazon connection

Connect the seller's authorized SP-API application with Login with Amazon authorization and appropriate Orders, Finance/Reports and Inventory access. Implement credential encryption, token refresh, ownership validation, resumable syncs, report completion checks and API rate handling before advertising automatic syncing. Use the same owner-scoped financial records and validate API activity against imported charges before switching the live PNL over. Do not paste credentials into source control or messages.
