---
title: Offline-First Flutter POS & Inventory App Guide | Atif
h1: Building an offline-first POS and inventory app in Flutter
description: How to build a Flutter POS and inventory app that keeps selling without internet: a local database, an outbox, stock as movements and safe sync.
date: 2026-12-07
tags: Flutter, Dart, Architecture, Backend
cover: /assets/blog/offline-first-flutter-pos-inventory-app/cover.png
coverAlt: Offline-first Flutter POS cover showing sales saved to a local database, queued in an outbox and synced to the server when the network returns
services: flutter-development, backend-development
---

A point-of-sale app must keep billing when the internet drops. The way to build that in Flutter is offline-first: every sale is written to a local database on the device first, recorded in an outbox, and synced to the server in the background when the connection returns. Stock is stored as a list of movements, not a single number, so sales made offline on two devices can be merged without losing anything.

I've built an inventory management app with Flutter, FastAPI and SQL, and this post describes the patterns I'd use again for any shop-floor app: billing counters, warehouse scanners, field sales and delivery apps.

## Why "online with a cache" isn't enough

Many apps call the API for every action and cache the last response. That works for reading, but not for a shop counter. When the network drops in the middle of a bill:

- The cashier can't finish the sale, and the customer waits
- A retry may create the sale twice
- Stock numbers on different devices drift apart

Offline-first flips the order. The local database is what the app reads and writes. The server is where devices share their changes, not something the UI waits for.

## The building blocks

1. **A local database** with real tables and queries, such as SQLite through [drift](https://pub.dev/packages/drift) (pub.dev shows version 2.35.4 at the time of writing).
2. **Client-generated IDs** so a record has its permanent ID before the server has seen it.
3. **An outbox table** of changes waiting to be sent.
4. **A sync service** that pushes the outbox and pulls changes from the server.
5. **A server API that accepts the same change twice** without applying it twice.

## Client-generated IDs

If the server assigns IDs, an offline sale has no ID until it syncs, and anything that refers to it, like a receipt or a return, breaks. Generate a UUID on the device instead:

```dart lib/data/tables.dart
class Sales extends Table {
  TextColumn get id => text()();                       // UUID made on the device
  TextColumn get storeId => text()();
  TextColumn get deviceId => text()();
  IntColumn get totalPaise => integer()();
  DateTimeColumn get createdAt => dateTime()();
  BoolColumn get synced => boolean().withDefault(const Constant(false))();

  @override
  Set<Column> get primaryKey => {id};
}
```

Store money as integer paise, not `double`. Floating-point rounding errors on totals are a classic POS bug, and accountants notice them.

## Stock as movements, not a number

This is the most important decision in an inventory app. If each device stores `quantity = 12` and sends "set quantity to 11" after a sale, two offline devices selling the same item will overwrite each other. One sale disappears from the stock count.

Instead, record every change as a movement:

```dart lib/data/tables.dart
class StockMovements extends Table {
  TextColumn get id => text()();            // UUID
  TextColumn get productId => text()();
  IntColumn get change => integer()();      // -1 for a sale, +24 for a delivery
  TextColumn get reason => text()();        // sale, purchase, return, adjustment
  TextColumn get refId => text().nullable()(); // the sale or purchase it came from
  DateTimeColumn get createdAt => dateTime()();

  @override
  Set<Column> get primaryKey => {id};
}
```

Current stock is the sum of movements for a product. Movements from different devices never conflict: the server simply stores all of them. For speed, keep a cached total per product and update it when movements are added, but treat the movements as the truth.

This also gives you an audit trail for free. When stock doesn't match the shelf, you can see every sale, delivery and adjustment that led to the number.

## Writing a sale in one transaction

The sale, its line items, the stock movements and the outbox entry must all be saved together, or none of them:

```dart lib/data/sales_repository.dart
Future<void> recordSale(Sale sale, List<SaleLine> lines) {
  return db.transaction(() async {
    await db.into(db.sales).insert(sale.toCompanion());
    for (final line in lines) {
      await db.into(db.saleLines).insert(line.toCompanion());
      await db.into(db.stockMovements).insert(StockMovementsCompanion.insert(
        id: uuid.v4(),
        productId: line.productId,
        change: -line.qty,
        reason: 'sale',
        refId: Value(sale.id),
        createdAt: sale.createdAt,
      ));
    }
    await db.into(db.outbox).insert(OutboxCompanion.insert(
      id: uuid.v4(),
      kind: 'sale',
      payload: jsonEncode(sale.toSyncJson(lines)),
      createdAt: DateTime.now(),
    ));
  });
}
```

If the app crashes halfway, the transaction rolls back and the bill isn't half-saved.

## The sync loop

The sync service runs when the app starts, when connectivity returns, after each sale, and on a timer as a fallback. It does two things.

**Push:** send outbox entries in order. The server responds with the IDs it accepted, and the app deletes those entries. If the request fails, the entries stay and are retried later, with a growing delay between attempts.

**Pull:** ask the server for changes since the last sync, such as new products, price changes and stock movements from other devices, and apply them locally.

```dart lib/sync/sync_service.dart
Future<void> push() async {
  final batch = await outbox.oldest(limit: 50);
  if (batch.isEmpty) return;
  final accepted = await api.postChanges(batch);  // server returns accepted ids
  await outbox.deleteIds(accepted);
}
```

Don't rely on a "connected" signal alone. A phone can show Wi-Fi with no real internet. Treat a successful request as the only proof of connectivity.

## Making the server safe for retries

Retries are normal in offline-first apps: a request can reach the server and the response can be lost on the way back. The app then sends it again. The server must recognise duplicates:

- Use the client-generated UUID as the primary key, and ignore inserts that already exist
- Return success for duplicates, so the app clears its outbox
- Apply each batch in a database transaction

In my FastAPI backends this is usually an `INSERT ... ON CONFLICT DO NOTHING` on the sale ID, then the same for its lines and movements. I go through the structure of such a backend in [building a FastAPI backend for a Flutter app](/blog/fastapi-backend-for-flutter-app).

## Handling conflicts

Movements avoid most conflicts, but some data can still be edited in two places, like a product's price or name. For those, keep the rule simple and explain it to the client:

- **Server wins for master data.** Prices, product names and tax rates are edited in the admin panel and pushed to devices. Counter devices can't edit them.
- **Device wins for its own transactions.** A sale recorded on a device is a fact; the server never changes it, only adds returns or adjustments as new records.
- **Price at the time of sale.** Store the price used in each sale line, so a later price change doesn't rewrite old bills.

## What the cashier sees

Offline-first is also a UI problem. The cashier needs to know what's happening without being worried by it:

- A small indicator showing pending sales waiting to sync
- A clear warning if sync has failed for a long time, because a device that never syncs is a risk
- No spinners on billing actions: they're local, so they should be instant

Reports that need data from every device, like today's total for all counters, should say when they were last updated.

## Testing offline behaviour

I test these cases on real devices, not just the emulator:

- Turn on airplane mode, make sales, turn it off and check the server
- Kill the app during a sync and restart it
- Make sales of the same product on two offline devices, then sync both
- Send the same batch twice to the server and check nothing is doubled
- Change a price on the server while a device is offline

The repository and sync code should also have unit tests with a fake API, so these cases are checked on every change. My [Flutter testing strategy](/blog/flutter-testing-strategy) post covers how I organise those tests.

## FAQ

### Which local database is best for a Flutter POS app?

I prefer SQLite through drift for POS and inventory apps, because the data is relational (sales, lines, products, movements) and you need transactions and real queries for reports. Key-value stores are fine for settings, but not for billing data.

### Can Firebase handle offline sales instead?

Cloud Firestore has offline persistence and syncs automatically, which can work for simpler apps. For a POS with strict stock rules, reports and accounting exports, I usually prefer my own backend with SQL, for the reasons in [Firebase vs a custom backend](/blog/firebase-vs-custom-backend-flutter).

### How long can a device stay offline?

Technically as long as it has storage. In practice, set a policy with the business, for example a warning after a day without sync, because an offline device can't receive price changes and its sales aren't in central reports yet.

## Conclusion

An offline-first POS app writes everything locally, uses client-generated IDs, stores stock as movements, queues changes in an outbox and syncs with a server that safely accepts retries. None of this is exotic, but each piece prevents a real problem: lost sales, double sales, or stock that never matches the shelf.

If you need a POS, inventory or field app that keeps working on a bad network, see my [Flutter development](/flutter-development) and [backend development](/backend-development) services.

**Need a Flutter app or AI automation?** [Hire me](/#contact) and tell me what you're building. I'll reply with honest next steps.
