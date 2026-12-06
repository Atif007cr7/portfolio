---
title: Flutter Performance Checklist: Fix Jank Fast | Atif
h1: A practical Flutter performance checklist: find and fix jank, slow lists and big builds
description: A step-by-step Flutter performance checklist: profile in the right mode, cut rebuilds, fix slow lists and images, move heavy work off the UI thread.
date: 2026-12-07
tags: Flutter, Performance
cover: /assets/blog/flutter-performance-checklist/cover.png
coverAlt: Flutter performance checklist cover with a frame-timing chart, showing fewer rebuilds, lazy lists, resized images and work moved to isolates
services: flutter-development, mobile-app-development
---

Most Flutter performance problems come from a short list of causes: measuring in debug mode, rebuilding too much of the widget tree, building long lists eagerly, decoding images far larger than they're displayed, and doing heavy work like JSON parsing on the UI thread. Profile on a real device in profile mode, find the slow frames in DevTools, and fix the cause rather than guessing.

This is the checklist I go through when a client says "the app feels slow". It's ordered from what to check first to what to check last, because the early items fix most apps.

## 1. Measure in profile mode on a real device

Debug mode is deliberately slow: it includes extra checks and runs code in a way that's good for hot reload, not speed. Never judge performance in debug mode or on a fast emulator.

```bash
flutter run --profile
```

Use a real phone, ideally a low-cost or older one, because that's what many of your users have. A screen that's smooth on a flagship phone can stutter badly on a budget device.

Then open Flutter DevTools and use the **Performance** view. It shows each frame, and frames that took too long to build or render are highlighted. Click a slow frame to see which widgets were built and what took the time.

## 2. Find out whether the UI thread or the raster thread is slow

DevTools shows two timings per frame:

- **UI thread:** your Dart code: `build` methods, layout and your logic. If this is slow, you're rebuilding too much or doing heavy work in Dart.
- **Raster thread:** turning the layer tree into pixels on the GPU. If this is slow, look at expensive effects: large blurs, many clips, opacity on big subtrees, or huge images.

Knowing which thread is slow tells you which half of this checklist to read.

## 3. Cut unnecessary rebuilds

When `setState` or a state management notifier fires, Flutter rebuilds the widget that listens and everything below it. Rebuilding is usually cheap, but rebuilding an entire screen on every keystroke or every animation tick adds up.

**Use `const` constructors** wherever you can. A `const` widget is created once and skipped during rebuilds.

**Push state down.** If only a counter changes, don't call `setState` at the top of the page. Move the changing part into its own small widget.

```dart
// Rebuilds only the text, not the whole page.
class CartBadge extends StatelessWidget {
  const CartBadge({super.key});

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<int>(
      valueListenable: cart.count,
      builder: (context, count, _) => Text('$count'),
    );
  }
}
```

**Watch only what you need.** With Riverpod, use `select` to rebuild only when one field changes. With Bloc, use `buildWhen` or `BlocSelector`. With Provider, use `context.select`. I compare these libraries in [Provider vs Riverpod vs Bloc](/blog/flutter-state-management-provider-riverpod-bloc).

**Turn on rebuild tracking.** DevTools can show how many times each widget rebuilt. A widget rebuilding hundreds of times while you scroll is a clear target.

## 4. Build long lists lazily

`ListView(children: [...])` builds every item up front, even ones far off screen. For long or unknown-length lists, use a builder so Flutter only builds what's visible:

```dart
ListView.builder(
  itemCount: products.length,
  itemExtent: 72,                       // fixed height makes scrolling cheaper
  itemBuilder: (context, i) => ProductTile(product: products[i]),
)
```

More list tips:

- Give items a fixed height with `itemExtent` or `prototypeItem` when possible
- Don't put a `ListView` inside a `Column` with `shrinkWrap: true` for long lists; it builds everything. Use `CustomScrollView` with slivers instead
- Paginate data from the API rather than loading thousands of rows at once
- Keep item widgets simple and `const` where possible

## 5. Decode images at the size you display them

A 4000×3000 photo shown as a 100×100 thumbnail still gets decoded at full size by default, using a lot of memory and time. Tell Flutter the size you need:

```dart
Image.network(
  product.imageUrl,
  width: 100,
  height: 100,
  cacheWidth: 200,   // roughly display size × device pixel ratio
  fit: BoxFit.cover,
)
```

Better still, ask your backend or CDN for a properly sized thumbnail. Use a caching image package for network images so the same image isn't downloaded on every scroll, and prefer WebP over PNG for photos to keep downloads small.

## 6. Move heavy work off the UI thread

Parsing a large JSON response, sorting thousands of items, generating a PDF or processing an image in Dart all run on the same thread that builds frames. While they run, the UI freezes.

```dart
final products = await Isolate.run(() => parseProducts(responseBody));
```

`Isolate.run` (or Flutter's `compute`) runs the function on a separate isolate and returns the result. Use it for anything that takes more than a few milliseconds. It's one of the Dart features I cover in [10 Dart features every Flutter developer should know](/blog/dart-features-every-flutter-developer-should-know).

Also check your startup: don't initialise every SDK, load every setting and open every database before showing the first screen. Initialise what the first screen needs, show it, then load the rest.

## 7. Watch out for expensive effects

On the raster side, the usual suspects are:

- **Opacity on large subtrees.** Animating the opacity of a whole screen is expensive. Use `FadeTransition` or `AnimatedOpacity`, or apply opacity to the colour of a single element instead.
- **Clipping.** `ClipRRect` and `ClipPath` on many list items add up. Use `borderRadius` on `BoxDecoration` or `Card` where possible.
- **Blur.** `BackdropFilter` is costly, especially over large areas or in lists.
- **Shadows on many items.** Large, soft shadows on every list item are expensive to draw.

`RepaintBoundary` can help when one part of the screen animates constantly, like a progress indicator, and the rest is static. It separates them into different layers so the static part isn't repainted. Measure before and after; it isn't free either.

## 8. Animations

- Use the built-in implicit animations (`AnimatedContainer`, `AnimatedOpacity`) for simple cases
- Dispose every `AnimationController` in `dispose`
- Don't run animations that aren't visible, like a looping animation on a tab the user has left
- Avoid rebuilding big subtrees from an animation; pass a static `child` to `AnimatedBuilder` so only the animated part rebuilds

## 9. Memory leaks

Leaks make an app slower the longer it runs. Common causes in Flutter:

- Stream subscriptions, timers and controllers that are never cancelled or disposed
- Listeners added to global objects and never removed
- Caching every image or API response forever

DevTools' **Memory** view shows whether memory keeps growing as you open and close the same screen. If it does, something on that screen isn't being released.

## 10. App size and startup time

A smaller app downloads and installs faster, which matters a lot on mobile data. Check what's taking space:

```bash
flutter build apk --analyze-size --target-platform android-arm64
```

Then remove unused packages, compress assets, avoid bundling large fonts you don't use, and publish an Android App Bundle so the Play Store delivers only what each device needs. Measure cold start time on a low-end phone as well, and keep the work before the first frame small.

## A quick checklist to copy

- Profile in `--profile` mode on a low-end real device
- Check whether the UI or raster thread is slow
- Add `const`, push state down, select only the data each widget needs
- Use `ListView.builder` and slivers; paginate data
- Resize images with `cacheWidth` or server-side thumbnails
- Move parsing and processing to `Isolate.run`
- Reduce opacity, clipping, blur and heavy shadows
- Dispose controllers and cancel subscriptions
- Analyse app size and startup work

## FAQ

### Is Flutter slower than native apps?

For typical business apps, a well-built Flutter app feels as smooth as a native one. Performance problems in Flutter apps almost always come from the app's own code, like the issues in this checklist, not from the framework itself.

### Why is my Flutter app smooth in the emulator but slow on my phone?

The emulator runs on your computer's powerful CPU, and you may also be testing in debug mode. Always test in profile mode on a real device, especially a budget phone.

### Does state management affect performance?

The library itself rarely matters. What matters is how much of the tree rebuilds when state changes. Any of the popular options can be fast if each widget listens only to the data it needs.

## Conclusion

Flutter performance work is mostly about measuring properly and fixing a handful of common causes: too many rebuilds, eager lists, oversized images, heavy work on the UI thread and expensive visual effects. Start with profile mode and DevTools on a real low-end device, fix the biggest problem first, and measure again.

If your app feels slow and you want someone to find out why, my [Flutter development](/flutter-development) service includes performance reviews and fixes.

**Need a Flutter app or AI automation?** [Hire me](/#contact) and tell me what you're building. I'll reply with honest next steps.
