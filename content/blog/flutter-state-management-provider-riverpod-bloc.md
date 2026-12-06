---
title: Provider vs Riverpod vs Bloc: Flutter State Guide | Atif
h1: Flutter state management: how to choose between Provider, Riverpod and Bloc
description: Provider, Riverpod or Bloc? A practical way to choose Flutter state management by app size, team, testing and async data, from real project work.
date: 2026-12-07
tags: Flutter, Dart, State management
cover: /assets/blog/flutter-state-management-provider-riverpod-bloc/cover.png
coverAlt: Provider vs Riverpod vs Bloc cover comparing the three Flutter state management options: simple sharing, compile-safe async data, and event-driven state
services: flutter-development, mobile-app-development
---

Pick **Provider** for small apps where a few objects need to be shared down the widget tree. Pick **Riverpod** when most of your state is async data from an API or database and you want caching, loading and error states handled for you. Pick **Bloc** when several developers work on the app, the business rules are complex, and you want every user action recorded as an event you can test.

That's the short answer. The rest of this post explains how I actually make the choice on client projects, with the same small feature written three ways so you can compare them side by side.

## Why this decision matters more than it looks

State management is the part of a Flutter app you touch on every screen. Change it halfway through and you rewrite most of the presentation layer. I've joined projects where three approaches were mixed in the same codebase because each developer used what they knew, and every new feature started with the question "which pattern does this screen use?"

The good news is that all three options are mature and well maintained. At the time of writing, pub.dev lists [provider](https://pub.dev/packages/provider) 6.1.5+1, [flutter_riverpod](https://pub.dev/packages/flutter_riverpod) 3.5.0 and [flutter_bloc](https://pub.dev/packages/flutter_bloc) 9.1.2. None of them is a wrong answer. The wrong answer is choosing without thinking about the app you're actually building.

## The example: a product list with a refresh button

To compare fairly, here's one feature: load a list of products from an API, show a spinner while loading, show an error with a retry button if it fails, and let the user pull to refresh. This is exactly the kind of screen I build in inventory and POS apps.

Assume a repository that already exists:

```dart lib/data/product_repository.dart
class ProductRepository {
  ProductRepository(this._api);
  final ApiClient _api;

  Future<List<Product>> fetchProducts() async {
    final json = await _api.get('/products');
    return (json as List).map((e) => Product.fromJson(e)).toList();
  }
}
```

The repository stays the same in all three versions. Only the layer between it and the widgets changes.

## Provider: simple and close to Flutter

Provider is a thin wrapper around Flutter's own `InheritedWidget`. You usually pair it with a `ChangeNotifier` that holds the state and calls `notifyListeners()` when something changes.

```dart lib/products/product_notifier.dart
class ProductNotifier extends ChangeNotifier {
  ProductNotifier(this._repo);
  final ProductRepository _repo;

  List<Product> products = [];
  bool loading = false;
  String? error;

  Future<void> load() async {
    loading = true;
    error = null;
    notifyListeners();
    try {
      products = await _repo.fetchProducts();
    } catch (e) {
      error = 'Could not load products';
    } finally {
      loading = false;
      notifyListeners();
    }
  }
}
```

**Where it shines:** small apps, prototypes, and teams new to Flutter. There's very little to learn, and the code reads like plain Dart.

**Where it hurts:** you manage the loading and error flags yourself on every screen, and it's easy to forget one. Nothing stops you from setting `loading = false` and forgetting `notifyListeners()`. As the app grows, notifiers start depending on each other, and the order in which you create them in the widget tree starts to matter. Provider also throws at runtime, not compile time, if you read a type that was never provided above that widget.

## Riverpod: async data without the boilerplate

Riverpod was written by the same author as Provider to fix those problems. Providers are declared globally, not in the widget tree, so reading a missing one is impossible. Async state is a first-class type: `AsyncValue` is either data, loading or error, and the UI has to handle all three.

```dart lib/products/products_provider.dart
final productRepositoryProvider = Provider((ref) => ProductRepository(ref.watch(apiClientProvider)));

final productsProvider = FutureProvider<List<Product>>((ref) {
  return ref.watch(productRepositoryProvider).fetchProducts();
});
```

And the screen:

```dart lib/products/products_page.dart
class ProductsPage extends ConsumerWidget {
  const ProductsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final products = ref.watch(productsProvider);
    return RefreshIndicator(
      onRefresh: () => ref.refresh(productsProvider.future),
      child: products.when(
        data: (items) => ProductList(items: items),
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => RetryView(onRetry: () => ref.invalidate(productsProvider)),
      ),
    );
  }
}
```

That's the whole feature. Caching, refresh and the three states come free. If another screen watches `productsProvider`, it reuses the same data instead of calling the API again.

**Where it shines:** apps that are mostly "fetch, show, refresh": dashboards, catalogues, profile screens. Testing is pleasant because you override any provider in a `ProviderContainer` without touching the widget tree. Riverpod also has optional code generation with `@riverpod` annotations; the [riverpod_generator](https://pub.dev/packages/riverpod_generator) page itself says it's entirely optional, so I only add it when the team already uses build_runner.

**Where it hurts:** the mental model is different from plain Flutter. `ref.watch`, `ref.read`, `ref.listen`, auto-dispose and family providers take time to learn, and I've seen juniors use `ref.read` inside `build` and then wonder why the screen doesn't update.

## Bloc: events in, states out

Bloc separates what happened (events) from what the screen should show (states). Every user action becomes an event object, and the bloc turns events into new states.

```dart lib/products/products_bloc.dart
sealed class ProductsEvent {}
final class ProductsRequested extends ProductsEvent {}

sealed class ProductsState {}
final class ProductsLoading extends ProductsState {}
final class ProductsLoaded extends ProductsState {
  ProductsLoaded(this.items);
  final List<Product> items;
}
final class ProductsFailed extends ProductsState {}

class ProductsBloc extends Bloc<ProductsEvent, ProductsState> {
  ProductsBloc(this._repo) : super(ProductsLoading()) {
    on<ProductsRequested>((event, emit) async {
      emit(ProductsLoading());
      try {
        emit(ProductsLoaded(await _repo.fetchProducts()));
      } catch (_) {
        emit(ProductsFailed());
      }
    });
  }
  final ProductRepository _repo;
}
```

It's more code than Riverpod for the same feature. In return, every state is a named class, a `switch` over a sealed state class is checked by the compiler, and you can test the bloc with `bloc_test` by saying "when this event arrives, expect these states in this order".

**Where it shines:** bigger apps with several developers, complex rules such as a POS checkout with discounts, taxes and offline sync, and teams that value a strict, predictable structure. Code reviews get easier because every screen follows the same shape.

**Where it hurts:** boilerplate. For a simple settings screen, events and states can feel like ceremony. That's what **Cubit** is for: it's part of the same package, exposes methods instead of events, and you can upgrade a Cubit to a Bloc later.

## A side-by-side comparison

| Question | Provider | Riverpod | Bloc |
|---|---|---|---|
| Learning curve | Lowest | Medium | Medium to high |
| Async loading and error states | Manual | Built in with AsyncValue | Explicit state classes |
| Compile-time safety | Runtime errors possible | Strong | Strong with sealed states |
| Boilerplate | Low | Low | Higher (lower with Cubit) |
| Testing | Fine | Very good | Very good, event by event |
| Best fit | Small apps, prototypes | Data-heavy apps | Large teams, complex rules |

## How I choose on a real project

These are the questions I ask in the first week, before any screen is built.

### How big will the app be in a year?

A small app for a single business, with ten screens and one developer, rarely needs Bloc. A product that will grow features every month, with more developers joining, benefits from Bloc's structure early, because adding structure later is a rewrite.

### Is most state async data or user-driven rules?

If most screens load data and show it, Riverpod saves a lot of code. If the hard part is rules, such as a cart that recalculates prices, applies offers and works offline, I want those rules in a Bloc or Cubit where each step is a testable event.

### Who will maintain it?

This one decides more than people admit. If the client's in-house team already knows Bloc, I use Bloc, even if I'd personally pick Riverpod for that app. A pattern the team understands beats a better pattern nobody can maintain.

### Can the business logic live outside the state layer?

Whatever I pick, I keep business logic in plain Dart classes (use cases or services) and the repository behind an interface. Then the state layer is thin, and switching from Provider to Riverpod later means rewriting the thin part, not the logic. I walk through that layout in my [Serverpod, BLoC and clean architecture tutorial](/blog/serverpod-flutter-bloc-clean-architecture).

## A note on Flutter 3.50

Flutter 3.50 formally deprecated the Material and Cupertino libraries inside the framework in favour of standalone `material_ui` and `cupertino_ui` packages. That doesn't change anything in this comparison, but recent versions of these state packages already depend on the new packages. Read the official [migration guide](https://docs.flutter.dev/release/breaking-changes/material-ui-and-cupertino-ui) before you upgrade an existing app.

## FAQ

### Is Provider deprecated?

No. Provider is not deprecated and still works well. Its author later created Riverpod to solve Provider's limitations, but plenty of production apps run on Provider and there's no need to migrate a working app just because something newer exists.

### Can I use Riverpod and Bloc together?

You can, for example using Riverpod for dependency injection and Bloc for screen state. I avoid it unless there's a strong reason, because new developers then need to learn two systems and the boundary between them becomes a source of bugs.

### Is Bloc overkill for a small app?

Full Bloc with events usually is. A Cubit is not: it's a small class with methods that emit states, and it keeps the option to move to Bloc later without changing the widgets much.

### Which one is best for beginners?

Start with `setState`, then Provider, so you understand how state flows through the widget tree. After that, learn Riverpod or Bloc depending on what the jobs or projects around you use.

## Conclusion

There's no single best Flutter state management library. Provider is the simplest, Riverpod removes the most boilerplate for async data, and Bloc gives large teams a predictable structure. Decide based on the app's size, the kind of state it holds and who will maintain it, and keep your business logic outside the state layer so the decision isn't permanent.

If you're starting a new app and want the architecture right from day one, have a look at my [Flutter development](/flutter-development) service.

**Need a Flutter app or AI automation?** [Hire me](/#contact) and tell me what you're building. I'll reply with honest next steps.
