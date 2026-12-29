# Purchase recovery

Migration 0078 adds transactional fulfillment and verified delivery receipts.
Deploy it before the matching rc-webhook and receipt-aware client. Do not use
old iap_purchases.status='credited' alone as proof of delivery: old workers wrote
that status before crediting. The migration backfills only rows proven by a
matching gem ledger entry. Currency and the new verified marker commit together.

The client journals store transaction ID, product and owning account locally.
After checkout it polls the account's verified receipt, not its gem balance.
Foreground/shop wallet refresh retries pending entries. Receipts cannot credit
currency, and a different account cannot adopt the pending purchase.

Check store transaction identifiers in RevenueCat sandbox on both platforms.
StoreKit test identifiers can differ from webhook identifiers; unmatched IDs
remain pending rather than guessing a delivery from amount or time. A device
storage failure or crash between checkout and journaling can still require
support lookup. This is not a complete receipt-restoration service.

Refund/uncancellation/transfer events are durably deduplicated in
public.iap_review_events before acknowledging them. Failed recording returns 500
for retry. Review unresolved rows daily before enabling paid acquisition.

Operator procedure:
1. Verify the event against the store/RevenueCat and the original receipt.
2. Inspect that transaction's gem ledger and subsequent exchanges/spending.
3. For an account transfer, never mint a second copy of consumed gems. Reconcile
   entitlement ownership and any unspent value under an approved support policy.
4. For a refund, determine the recoverable balance; do not make wallets negative
   or silently confiscate unrelated winnings. Record any adjustment as a new,
   idempotent ledger transaction referencing the review event.
5. Record resolved_at and a factual resolution after reconciliation succeeds.

Automatic clawback and entitlement-transfer execution are not implemented.
They require a product/support policy for spent currency and ownership disputes.
The review queue prevents silent loss of these events while that policy is set.

## Packs (0107)

A pack is one row in public.iap_packs: designs, gems and coins sold together as
one consumable product. fulfill_pack gives all of it with a verified receipt in
one transaction, so a receipt with fulfillment_verified proves the whole pack.
The coins are in wallet_txns and the gems in gem_txns, both under
`rc:<transaction id>`.

Release order: apply 0107, deploy rc-webhook, add the product to the stores and
RevenueCat, then switch the offer on. Until rc-webhook knows a product it
answers 400 and RevenueCat keeps retrying.

- Switch the offer on or off: `update public.iap_packs set active = true where
  product_id = 'pack.starter';`. Payments already made are delivered either way.
- Try it before launch: put the account id in `test_users`. That account sees the
  offer, and its sandbox payments are delivered, so list only our own accounts
  and empty the list afterwards.
- PACK_ITEM_ALREADY_OWNED in iap_review_events: a buyer already had one of the
  designs and was paid back its shop price. Nothing is owed.
- PACK_PAID_TWICE: a player paid again for a one-time pack and got repeat_gems
  instead of another pack. The app never offers it twice, so look at the
  account: one of these can be two phones at once, several mean a modified app.
  Point an honest player to the store's refund page.
- Refunds are recorded, not taken back, as for gems. By hand: delete the
  entitlements with source 'iap' for that pack's designs. If the player is
  wearing one, change it first, because a worn avatar is granted again when the
  shop opens.
