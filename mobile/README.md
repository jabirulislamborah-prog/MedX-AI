# MedDrill mobile apps

The iOS, iPadOS, and Android apps are Capacitor 8 shells around the existing hosted Next.js app at
`https://med-x-ai-eight.vercel.app`. They share one backend, database, authentication system, and
Supabase project with the website. There is no second API and no schema fork.

The same codebase also ships an installable PWA (`app/manifest.js`, `public/sw.js`,
`public/offline.html`).

## What is native

- Status bar, splash screen, keyboard resize, Android back button
- Haptics on answers, lesson completion, battles, and flashcards
- Share sheet for results, completions, invites, and leaderboards
- Native document picker for study uploads (PDF, PPTX, DOCX, XLSX, CSV, TXT)
- Offline banner driven by the Network plugin
- Optional device-local app lock (Face ID / fingerprint / device passcode)
- Optional local daily study reminder at 20:00
- `meddrill://` custom URL scheme

All native calls live in `lib/native/*` and no-op on the web.

## Prerequisites

| Tool | Version |
| --- | --- |
| Node | 22+ |
| Xcode | 26+ (iOS/iPadOS) |
| Android Studio | 2025.2.1+ with SDK 36 |
| JDK | 21 |
| CocoaPods | Not used; iOS uses Swift Package Manager |

This repository's development machine has Command Line Tools only, no Xcode, no JDK, and no
Android SDK. The native projects are generated and configured but **have not been compiled or run
on a simulator or device here**.

## Install and sync

```bash
npm install
npx cap copy          # copy mobile/www into both native projects
npx cap sync          # copy + update native plugin registrations
```

`mobile/www/index.html` is the branded offline/retry shell shown when the hosted app cannot load.

## Configuration

`capacitor.config.ts` reads:

- `MOBILE_APP_URL` — hosted origin; defaults to the live Vercel URL. Set this before a release build
  if the production domain changes.
- `appId` — `com.meddrill.app` (assumed; change before creating store records)
- `appName` — `MedDrill`
- `webDir` — `mobile/www`

**App-Bound Domains:** if you change the production host, update `WKAppBoundDomains` in
`ios/App/App/Info.plist` and the Android deep-link host filter. App-Bound Domains are enabled on
iOS, so the host must be listed.

## iOS

```bash
npx cap open ios
```

Select the `App` target, set your Development Team, and use a bundle identifier you control.
Build and run on an iPhone and iPad simulator or device.

- Orientations: portrait and landscape on iPhone and iPad
- `NSFaceIDUsageDescription` is present for the optional app lock
- `ITSAppUsesNonExemptEncryption` is `false` (standard HTTPS only)
- URL scheme `meddrill` is registered
- `PrivacyInfo.xcprivacy` is included in the App target resources
- Push notifications are **not** configured (see below)

Archive:

```bash
xcodebuild -project ios/App/App.xcodeproj -scheme App \
  -configuration Release -destination 'generic/platform=iOS' \
  -archivePath build/MedDrill.xcarchive archive
```

Then export an `.ipa` with your distribution certificate and upload with Xcode Organizer or
`xcrun altool`/Transporter. Signing credentials are not in this repository.

## Android

```bash
npx cap open android
```

`minSdk` 24, `targetSdk` 36. The manifest declares `INTERNET`, `POST_NOTIFICATIONS`, and `VIBRATE`,
uses `adjustResize`, disables cleartext traffic, and registers the `meddrill` deep link.

Generate a release keystore **outside version control**:

```bash
mkdir -p android/keystore
keytool -genkeypair -v -keystore android/keystore/meddrill-release.jks \
  -alias meddrill -keyalg RSA -keysize 2048 -validity 10000
```

Create `android/keystore.properties` (gitignored):

```properties
storeFile=keystore/meddrill-release.jks
storePassword=...
keyAlias=meddrill
keyPassword=...
```

`android/app/build.gradle` reads this file when present and signs the release build.

```bash
cd android
./gradlew assembleDebug     # debug APK
./gradlew bundleRelease     # Play Store AAB
```

## Versioning

- iOS: `MARKETING_VERSION` / `CURRENT_PROJECT_VERSION` in the Xcode target.
- Android: `versionCode` / `versionName` in `android/app/build.gradle`.

Increment the build number for every upload.

## Store preparation

- `mobile/store/apple-app-store.md` — listing copy, privacy answers, review notes
- `mobile/store/google-play.md` — listing copy, Data safety answers
- `mobile/store/screenshots.md` — required sizes and capture checklist
- `mobile/store/review-notes.md` — shared reviewer instructions and demo-account template
- `mobile/store/sample-pack-rights.md` — rights record and no-upload reviewer path for the
  built-in sample lesson pack

Uploading requires your Apple Developer Program and Google Play Console accounts. Nothing in this
repository submits, signs, or publishes an app.

## PWA

```bash
npm run build
npm start
```

The service worker registers only in production browsers and never inside the Capacitor shell.
It precaches the offline page, manifest, icons, and static build assets; navigations fall back to
`/offline.html`. Authenticated SSR pages are not available offline.

## Known limitations and follow-ups

1. **Remote-origin shell.** Capacitor documents `server.url` for development. It is used here
   deliberately to keep SSR, cookie auth, payments, and file parsing intact. Apple Review
   guideline 4.2 may still treat the app as a website wrapper; the native features reduce but do
   not eliminate that risk.
2. **Remote push is not implemented.** It needs a Firebase project, an APNs key, a device-token
   table, and a sender. Current reminders are scheduled locally on the device.
3. **Universal links are not implemented.** They need your Apple Team ID, a controlled domain, and
   hosted `apple-app-site-association` / `assetlinks.json` files. The `meddrill://` scheme works now.
4. **Offline study is limited** to the branded retry shell and cached static assets. Offline lesson
   packs would require a local database and sync design.
5. **Billing.** Checkout is disabled on `/pricing`. If it is enabled, App Store and Play billing
   rules apply; do not link out to external checkout from the apps without reviewing store policy.
6. **Account deletion** is available in the app at Profile → Delete account and documented at
   `/account-deletion`, satisfying the store requirement for apps with account creation.

## Verification performed

- `npm run lint`, `npm test`, `npm run build` in the web project
- `npx cap copy` for both platforms
- Xcode project plist lint and privacy-manifest resource registration
- Android manifest XML and generated icon/splash presence
- Mobile-width preview of public pages

Not performed: iOS/Android compilation, simulator/device runs, push delivery, signing, store uploads.
