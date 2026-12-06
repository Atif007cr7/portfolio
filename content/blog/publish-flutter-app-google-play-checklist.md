---
title: Publish a Flutter App on Google Play: Checklist | Atif
h1: How to publish a Flutter app on Google Play: a complete checklist
description: Publish a Flutter app on Google Play step by step: signing, app bundle, target API level, closed testing, Data safety, privacy policy and account deletion.
date: 2026-12-07
tags: Flutter, Google Play, Mobile apps
cover: /assets/blog/publish-flutter-app-google-play-checklist/cover.png
coverAlt: Google Play publishing checklist cover for Flutter apps: sign the app bundle, run closed testing, complete the policy forms and release
services: mobile-app-development, flutter-development
---

To publish a Flutter app on Google Play, you build a signed Android App Bundle with `flutter build appbundle`, create the app in Play Console, complete the store listing and policy forms (privacy policy, Data safety, content rating, target audience), upload the bundle to a testing track, and then promote it to production. New personal developer accounts must first run a closed test with at least 12 testers for 14 days.

I've published and updated Flutter apps on Google Play for clients and for myself, including a children's app under the stricter Families policy. This is the checklist I follow, in order.

## Before you start: the developer account

You need a Google Play developer account, either personal or organisation. Organisation accounts need business verification details. Decide this carefully: apps are tied to the account, and moving them later takes effort. For a client's business app, the app should usually live in the client's own organisation account, with you added as a user.

### The closed testing requirement for new personal accounts

According to Google's Play Console Help, personal developer accounts created after 13 November 2023 must run a closed test with **a minimum of 12 testers who have been opted in continuously for at least 14 days** before they can apply for production access ([Google Play Console Help](https://support.google.com/googleplay/android-developer/answer/14151465)). Plan for this: line up testers early, and give them a reason to actually use the app, because Google also asks about your testing when you apply.

## Step 1: set the app's identity

- **Application ID:** set `applicationId` in `android/app/build.gradle` (or `build.gradle.kts`), for example `com.yourcompany.yourapp`. It can never change after publishing.
- **App name and icon:** set the label in `AndroidManifest.xml` and generate adaptive icons for all densities.
- **Version:** in `pubspec.yaml`, `version: 1.0.0+1` means version name 1.0.0 and version code 1. Every upload needs a higher version code.

## Step 2: check the target API level

Google Play requires apps to target a recent Android API level. Google's [target API level requirements page](https://support.google.com/googleplay/android-developer/answer/11926878) says that from 31 August 2026, new apps and app updates must target Android 16 (API level 36) or higher. Check `targetSdk` in your app's Gradle file. Flutter templates often read it from Flutter's defaults, so confirm the actual value with your Flutter version, and test the app on an Android 16 device or emulator.

## Step 3: create an upload key and sign the release

Create a keystore once and keep it safe, with a backup outside your laptop:

```bash
keytool -genkey -v -keystore ~/upload-keystore.jks -keyalg RSA \
  -keysize 2048 -validity 10000 -alias upload
```

Reference it from a `key.properties` file that is **not** committed to Git, and configure the release signing config in Gradle as described in Flutter's Android deployment docs. Enrol in **Play App Signing** (the default for new apps): Google keeps the app signing key, and you sign uploads with your upload key. If you lose the upload key, Google can reset it; if you managed the app signing key yourself and lost it, you couldn't update the app.

## Step 4: build the app bundle

```bash
flutter build appbundle --release
```

The output is `build/app/outputs/bundle/release/app-release.aab`. Google Play needs app bundles for new apps; it generates optimised APKs for each device from it.

Before uploading, install a release build on a real device and test the main flows. Release mode can reveal problems that debug mode hides, such as code shrinking removing classes a plugin needs, or a missing internet permission.

## Step 5: create the app in Play Console

Create the app, choose the default language, app or game, and free or paid. **Free can't be changed to paid later**, so decide carefully.

Then work through the **Set up your app** section of the dashboard. The main items:

### Privacy policy

Every app needs a privacy policy URL that accurately describes what the app collects, including what third-party SDKs such as ads, analytics and crash reporting collect. Host it on your website, not in a document-sharing link. Write it to match the app, not from a generic template. For example, my [ABC Fun Land privacy policy](/privacy-policy) states exactly what the kids' app does and doesn't collect.

### App access

If parts of the app need a login, give the reviewers working test credentials and clear instructions. Missing credentials are one of the most common reasons for rejection.

### Ads

Declare whether the app contains ads. This shows as "Contains ads" on the store listing.

### Content rating

Fill in the questionnaire honestly. The rating is generated from your answers.

### Target audience and content

Choose the age groups. If you include children, the Families policy applies, with extra rules for ads, content and data. I wrote about what that means in practice in [building a kids' learning app in Flutter](/blog/build-kids-learning-app-flutter).

### Data safety

Declare what data the app collects and shares, why, and whether it's encrypted in transit and can be deleted. This must match your privacy policy and what your SDKs actually do. Check each SDK's documentation for its Data safety guidance.

### Account deletion

If your app lets users create an account, Google Play's User Data policy requires you to let users request deletion of their account and its associated data. According to Google's article [Understanding Google Play's app account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111), you must provide an in-app path to delete the account and a web link where users can request deletion without reinstalling the app, and you disclose that link in the Data safety form. When you delete an account, you must also delete the data linked to it; if you keep some data for reasons such as security, fraud prevention or legal compliance, say so clearly, for example in your privacy policy. A simple web page with a request form or email address works, as long as it names your app or developer and actually leads to deletion.

### Government, financial, health and other declarations

Depending on your app's category, there may be extra declarations, such as for health apps, financial features or apps using sensitive permissions like location in the background. Answer only what applies, and remove any permission you don't need.

## Step 6: the store listing

- **Short description** and **full description**: describe what the app does in plain words. Don't stuff keywords or mention other apps.
- **App icon:** 512×512 PNG.
- **Feature graphic:** 1024×500.
- **Screenshots:** real screenshots of the app for phones, and tablets if you support them.
- **Category and contact details:** a support email is required.

Make sure screenshots and descriptions match the actual app. Misleading listings are a policy violation.

## Step 7: testing tracks

Play Console has internal testing, closed testing and open testing tracks before production.

- **Internal testing** is fast and good for your own team.
- **Closed testing** is required for new personal accounts, as described above, and useful for any app.
- **Pre-launch report:** Google runs your app on test devices and reports crashes, accessibility issues and security warnings. Read it.

## Step 8: release to production

When testing is done, create a production release, add release notes, and choose a **staged rollout**, for example starting with a small percentage of users. If crash reports look fine, increase it. If something goes wrong, you can halt the rollout.

Review times vary. New apps and apps for children can take longer, so don't plan a launch event for the day you submit.

## Step 9: after launch

- Watch **Android vitals** for crashes and ANRs (app not responding)
- Reply to reviews, especially negative ones, politely and with a fix
- Keep the target API level current every year
- Update the Data safety form whenever you add an SDK or start collecting new data

## Common rejection reasons I've seen

- Login required but no test account provided
- Privacy policy missing, generic, or not matching the Data safety form
- A permission requested without a clear need, such as SMS or background location
- Store listing that mentions features the app doesn't have
- Children's apps using an ad SDK or ad settings not suitable for children

## FAQ

### How long does Google Play review take?

It varies by app and account. Simple updates are often reviewed quickly, while new apps, apps for children and apps with sensitive permissions can take several days or longer. Plan launches with a buffer.

### Do I need a Mac to publish a Flutter app on Google Play?

No. You can build and publish Android apps from Windows, macOS or Linux. You need a Mac only for building and publishing the iOS version on the App Store.

### Can I change the package name after publishing?

No. The application ID is permanent for that listing. Changing it means publishing a new app, and existing users won't get it as an update.

## Conclusion

Publishing a Flutter app on Google Play is mostly careful paperwork around a signed app bundle: the right target API level, safe signing keys, honest policy forms, a real privacy policy and account deletion, plus the closed test for new personal accounts. Do it in order, test the release build on real devices, and use a staged rollout.

If you'd rather have the app built and published for you, see my [mobile app development](/mobile-app-development) and [Flutter development](/flutter-development) services.

**Need a Flutter app or AI automation?** [Hire me](/#contact) and tell me what you're building. I'll reply with honest next steps.
