# Walmart out-of-stock Discord alerts

Run `supabase/walmart_stock_alerts.sql` in Supabase SQL Editor after the existing `walmart_sale_alerts.sql` and `walmart_wfs_inventory.sql` setup. Keep Walmart sale alerts enabled with the desired Discord channel webhook. No second webhook is required.

The migration schedules WFS checks every five minutes using the existing sale scheduler’s private URL/secret/bypass settings. It checks one enabled WFS account per invocation, rotating by oldest attempt; multiple accounts can take longer to revisit. Existing browser/manual WFS syncs also detect transitions. WFS tracking must be enabled and Walmart credentials need WFS inventory read access. The normal sale notification worker additionally drains pending stock alert delivery.

Only an observed transition from positive available units to zero queues an alert. Initial zero-stock imports, repeated zero snapshots and absent/stale catalog rows are silent. A restock rearms that SKU. Reserved units may explain unavailable stock, so the message does not claim every unit sold. Seller-fulfilled stock is not polled by this WFS tracker.

Messages use the saved Walmart sales webhook, SOUL logo, short linked product name, verified product image when available, SKU, reserved/inbound quantities and stock links. Delivery records are scoped by owner and visible in `walmart_stock_alert_events`. Explicit Discord rate limits retry up to five attempts; uncertain delivery is retained for inspection rather than automatically repeated. Disabling/re-enabling sale alerts cancels older pending stock events.

No historical alerts are backfilled. Stock sync continues if the optional alert migration is not installed. After deployment and migration, verify future transitions in the saved delivery table; no live Discord test is needed.
