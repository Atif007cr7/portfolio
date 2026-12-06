---
title: Flutter Testing Strategy: Unit, Widget, Integration | Atif
h1: A practical Flutter testing strategy: what to test with unit, widget and integration tests
description: Which Flutter tests to write and where: unit tests for logic, widget tests for screens, integration tests for key flows, with fakes, mocktail and CI.
date: 2026-12-07
tags: Flutter, Testing, Dart
cover: /assets/blog/flutter-testing-strategy/cover.png
coverAlt: Flutter testing strategy cover showing many fast unit tests, fewer widget tests and a small set of integration tests for critical user flows
services: flutter-development, mobile-app-development
---

A practical Flutter testing strategy has three layers: many fast **unit tests** for business logic and state classes, a good number of **widget tests** for screens and their states, and a small set of **integration tests** that run the most important user flows on a real device or emulator. Test the logic where bugs are expensive, keep the slow tests few, and run everything automatically on every push.

On client projects, I don't aim for a coverage percentage. I aim for confidence that the things which would hurt the business, like payments, bookings, stock and sign-in, can't break silently. Here's how I organise that.

## Why bother testing a Flutter app?

Manual testing catches obvious problems, but not the ones that come back later: a fix in the cart breaks the discount calculation, a refactor changes what happens when the API returns an empty list, a package upgrade changes date formatting. Automated tests catch those in seconds, every time.

Tests also make AI-assisted coding safer. When an assistant changes code, a good test suite tells you immediately if it broke something, which I talk about in [using AI coding assistants without shipping bugs](/blog/ai-coding-assistants-without-shipping-bugs).

## Design for testability first

Testing is easy when the code is structured for it and painful when it isn't. Three habits make the biggest difference:

- **Keep logic out of widgets.** Calculations, validation and decisions belong in plain Dart classes, use cases, or state classes (Bloc, Cubit, notifiers), not inside `build` methods.
- **Depend on interfaces.** Screens and state classes should depend on a repository interface, not directly on HTTP or the database. Then tests can pass in a fake.
- **Inject dependencies.** Pass dependencies in through constructors or your state management's dependency system, so tests can swap them.

I describe this layered structure in detail in my [Serverpod, BLoC and clean architecture tutorial](/blog/serverpod-flutter-bloc-clean-architecture).

## Layer 1: unit tests

Unit tests check one class or function with no Flutter UI. They run in milliseconds, so you can have hundreds.

**What to unit test:**

- Calculations: totals, taxes, discounts, stock levels
- Validation rules
- Parsing and mapping JSON to models
- State classes: given these inputs, which states come out?
- Date and time logic, which is a frequent source of bugs

```dart test/cart/cart_totals_test.dart
import 'package:test/test.dart';

void main() {
  group('CartTotals', () {
    test('applies GST on the discounted subtotal', () {
      final totals = CartTotals.from(
        lines: [CartLine(pricePaise: 10000, qty: 2)],
        discountPaise: 2000,
        gstPercent: 18,
      );
      expect(totals.subtotalPaise, 18000);
      expect(totals.taxPaise, 3240);
      expect(totals.totalPaise, 21240);
    });

    test('never goes below zero when the discount is larger than the subtotal', () {
      final totals = CartTotals.from(
        lines: [CartLine(pricePaise: 500, qty: 1)],
        discountPaise: 1000,
        gstPercent: 18,
      );
      expect(totals.totalPaise, 0);
    });
  });
}
```

Notice the second test. The edge cases are where tests earn their keep.

### Testing state classes

For Bloc and Cubit, the `bloc_test` package lets you describe "when this happens, expect these states". With `mocktail` you can fake the repository without code generation:

```dart test/products/products_bloc_test.dart
class MockProductRepository extends Mock implements ProductRepository {}

void main() {
  late MockProductRepository repo;
  setUp(() => repo = MockProductRepository());

  blocTest<ProductsBloc, ProductsState>(
    'emits loading then loaded when the repository returns products',
    setUp: () => when(() => repo.fetchProducts()).thenAnswer((_) async => [testProduct]),
    build: () => ProductsBloc(repo),
    act: (bloc) => bloc.add(ProductsRequested()),
    expect: () => [isA<ProductsLoading>(), isA<ProductsLoaded>()],
  );

  blocTest<ProductsBloc, ProductsState>(
    'emits failed when the repository throws',
    setUp: () => when(() => repo.fetchProducts()).thenThrow(Exception('offline')),
    build: () => ProductsBloc(repo),
    act: (bloc) => bloc.add(ProductsRequested()),
    expect: () => [isA<ProductsLoading>(), isA<ProductsFailed>()],
  );
}
```

With Riverpod, create a `ProviderContainer` with overrides for the repository provider and read the provider under test. The idea is the same: real logic, fake data source. I compare the libraries in [Provider vs Riverpod vs Bloc](/blog/flutter-state-management-provider-riverpod-bloc).

## Layer 2: widget tests

Widget tests render a widget in a test environment, without a device, and let you tap, type and check what's on screen. They're slower than unit tests but still fast.

**What to widget test:**

- Each important screen in each state: loading, data, empty and error
- Forms: validation messages appear, the submit button is disabled until the form is valid
- Navigation from a tap to the right screen
- Accessibility basics, such as tappable elements having labels

```dart test/products/products_page_test.dart
void main() {
  testWidgets('shows a retry button when loading fails', (tester) async {
    final bloc = MockProductsBloc();
    when(() => bloc.state).thenReturn(ProductsFailed());

    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider<ProductsBloc>.value(value: bloc, child: const ProductsPage()),
      ),
    );

    expect(find.text('Could not load products'), findsOneWidget);
    await tester.tap(find.text('Retry'));
    verify(() => bloc.add(any(that: isA<ProductsRequested>()))).called(1);
  });
}
```

A few tips:

- Use `pumpAndSettle` carefully; it waits for all animations and can hang on endless ones like progress indicators. Use `pump` with a duration instead.
- Find widgets by text or by `Key` for important elements, rather than by type, which breaks easily.
- Test empty and error states. They're often untested and broken in production.

### Golden tests

Golden tests compare a screenshot of a widget with a saved reference image. They catch unintended visual changes in design-heavy components. They can be fragile across platforms and font rendering, so I use them only for a few key components, and generate the reference images on the same platform as CI.

## Layer 3: integration tests

Integration tests run the real app on a device or emulator, using Flutter's `integration_test` package. They're slow and more fragile, so keep them for the flows that matter most:

- Sign in and sign out
- The main money flow: add to cart, checkout, payment success screen
- Creating a booking end to end
- Anything that depends on platform behaviour, like permissions or deep links

Point integration tests at a test backend or a local mock server, never production. Seed known test data before each run so results are predictable.

## Test data, fakes and helpers

As a test suite grows, setup code starts to repeat. A little organisation keeps tests readable:

- **Test data builders.** A small function like `testProduct(price: 500)` that fills in sensible defaults for every other field. Tests then show only the values that matter to them.
- **Fakes for repositories.** A `FakeProductRepository` that keeps products in a list is often clearer than a mock with many `when` calls, and it can be reused across unit and widget tests.
- **A shared `pumpApp` helper** for widget tests that wraps the widget in the app's theme, localisation and providers, so each test doesn't repeat that setup.
- **Fixed clocks.** Code that uses `DateTime.now()` directly is hard to test. Pass in a clock or a "now" function, so tests can control the date and time.

Keep test files mirroring the `lib` folder structure, so it's obvious where the tests for any class live.

## What not to test

- Flutter's own widgets: you don't need to test that a `Text` shows text
- Trivial getters and constructors with no logic
- Implementation details that change often, like exact widget nesting

Every test has a maintenance cost. Spend it where a bug would hurt.

## Run tests automatically

Tests that aren't run don't protect anything. Set up CI, for example GitHub Actions, to run on every push and pull request:

```yaml .github/workflows/test.yml
name: test
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: subosito/flutter-action@v2
        with:
          channel: stable
      - run: flutter pub get
      - run: flutter analyze
      - run: flutter test
```

Run the slower integration tests on a schedule or before releases, and block merges when unit or widget tests fail.

## When a bug escapes

When a bug reaches users, write a test that reproduces it before fixing it. The test fails, you fix the code, the test passes, and that bug can't return unnoticed. Over time, your suite becomes a record of every real problem the app has had.

## FAQ

### How much test coverage should a Flutter app have?

There's no magic number. High coverage of business logic, payments, bookings and data handling matters far more than coverage of simple UI code. Use coverage reports to find untested important code, not as a target in itself.

### Should I use mockito or mocktail?

Both work. Mocktail doesn't need code generation, which keeps setup simpler, so I use it in most projects. Hand-written fakes are also fine, and often clearer for repositories.

### Are integration tests worth it for a small app?

A few, yes: for sign-in and the main flow that earns the business money. Even two or three integration tests catch problems that unit and widget tests can't, like a broken plugin or a navigation issue on a real device.

## Conclusion

Structure your app so logic lives outside widgets behind interfaces, then test in three layers: lots of fast unit tests for logic and state, widget tests for each screen's states, and a few integration tests for the flows that matter most. Run them on every push, and turn every escaped bug into a new test.

If you want an app built with tests from the start, or tests added to an existing app, see my [Flutter development](/flutter-development) and [mobile app development](/mobile-app-development) services.

**Need a Flutter app or AI automation?** [Hire me](/#contact) and tell me what you're building. I'll reply with honest next steps.
