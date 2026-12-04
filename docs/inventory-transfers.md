# Simple inventory and WFS stock moves

Deploy the code and run `supabase/walmart_inventory_transfers.sql` once in Supabase SQL Editor, after the existing `walmart_inventory.sql`. Receipt reconciliation also uses the existing `wfs_shipments` tracking table when installed. This migration changes no sales, settled fees or order COGS.

- **At home** is the default. Add purchases with quantity and total landed cost; choose At home or On order.
- **Mark received** moves an on-order purchase to At home.
- Expand **Manage**, select **Send to WFS**, enter the quantity and exact Walmart shipment ID, and confirm physical dispatch. Merely creating a Walmart shipment does not move stock.
- Partial sends split a purchase lot atomically. Aggregate purchased units, recorded sold units and remaining stock cost are conserved. Full sends with no sold units move the original lot. The version guard prevents retries or stale browser sessions from subtracting again.
- **On the way to WFS** holds sent units. Once the linked Walmart shipment is completely received, an inventory refresh persistently moves its linked lots to At WFS. Partial receiving and arrival alone do not identify SKU-level receipt and do not move an entire lot. Background WFS tracking must be configured for automatic shipment updates; inventory reads reconcile the saved status. The inventory screen checks saved updates every minute while visible, except during editing.
- **At WFS** shows tracked purchase balances, not live sellable quantities. Use **More actions → Live WFS available stock** for Walmart's availability. Never add the two balances together.
- Legacy ambiguous stages, including `listed`, appear under **Needs review**. Purchase history, CSV tools, edits and the profit planner remain under More actions. Old sold-out lots are kept there.
- Sales do not automatically decrement purchase-lot balances. Existing saved/imported sold quantities remain authoritative. CSV snapshot imports may replace a lot's stage and quantities: review them before saving. Correct cancellations/returns and mistaken shipment links in purchase history; they are never silently restored to At home.

Verification uses synthetic accounts, a real Postgres-compatible test database, and mocked Walmart/Discord responses. No production migration, shipment or Discord notification is sent by tests.
