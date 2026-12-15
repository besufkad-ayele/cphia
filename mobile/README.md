# CPHIA Shift

This Capacitor companion shares location for one active assignment. It runs alongside the existing volunteer portal and desk. Installing the web shortcut alone does not install the companion.

## Configure a test deployment

Use a dedicated HTTPS staging origin and a test database with the Live Floor schema from `supabase/migrations/035_live_tracking.sql` followed by `supabase/migrations/036_tracking_history.sql`. Set `TRACKING_MODE=live` and `TRACKING_MOBILE=enabled` on that server. Keep sample mode for fictional practice. Avoid logging Authorization headers, request bodies and pairing responses.

From the mobile directory, install the pinned packages with `npm ci`. Export `TRACKING_APP_URL` as the bare HTTPS staging origin in the build shell. The build copies this public origin into the application. Never put a signing key or database secret here. Without the variable, the app intentionally disables pairing.

- iOS requires Xcode and CocoaPods. Run `npm run sync:ios`, open `ios/App/App.xcworkspace`, choose the signing team and an available bundle identifier, and run on an iPhone.
- Android requires a compatible Java toolchain and Android SDK 36. Run `npm run sync:android`, open the android project in Android Studio, or run `./gradlew :app:assembleDebug` from the android directory.
- The manual **Android debug build** workflow can also build a debug APK with Java 21. Leave the origin blank to check compilation with pairing disabled.
- Run `npm run sync` for both platforms on macOS. Rerun after changing the origin or bundled web files.

## Verify with test accounts

1. Check in a test volunteer. Stop foreground sharing if active. In the location card choose **Pair CPHIA Shift for background GPS** and generate a code. Enter it only on that person's phone. The code expires within five minutes.
2. Confirm the assignment and end time. Pairing alone should not trigger a GPS reading. Tap **Allow GPS and start sharing**. Grant location access, including precise location and notification permissions on Android. Verify the iOS background location indicator or Android ongoing notification.
3. Confirm a new timestamp on the assigned lead's map. Lock the phone and walk with it for several update intervals. Compare captured times, then repeat while using another app. The system can delay updates. A last-known pin alone does not prove background operation.
4. Stop locally and verify no later captures arrive. Repeat with the Android notification stop action, web stop, consent withdrawal, a break, checkout and shift expiry. Remote revocation blocks new uploads immediately on the server. The phone learns about revocation on the next upload or when the local lease expires. Pair again after a break.
5. Disconnect the phone. Check that stale readings are labelled and cannot cause a new zone escalation. The app sends fresh fixes only. It keeps its credential in memory and does not queue offline routes. A prolonged outage, OS termination or force quit requires pairing again.
6. Check that a different account cannot pair this assignment, manual location checks remain separate, and attendance remains unchanged. Test phone permission denial and GPS being turned off.

7. Verify that pairing with the default settings creates no playback points. Repeat with optional route playback enabled, check the confirmation on the phone, and open **Live Floor → History → Shift reports** as an authorized manager. Verify that withdrawing consent hides the route on the next request. A new code should default to playback off.
8. Check team staffing observations across two five-minute intervals. Compare incident timing with the operational alerts visible to that manager. Confidential and cancelled reports must be excluded.

## Operational limits

The Android implementation uses a user-started location foreground service. The iOS implementation starts Core Location while the app is active and uses the location background mode. Neither implementation restarts after reboot. The local stop button stops collection even if the server is unreachable. Server grants renew on accepted updates and expire after the longer of five minutes or three update intervals, bounded by shift end. While offline, stop on the device before leaving duty.

The native client uses the tracking store's existing rolling position record and scheduled checks. The server retention setting applies. Optional route playback is off by default and limited to the shorter of seven days and the configured retention period. Managers request one assignment at a time and access is audited. Expired points are excluded on read and removed during cleanup. Keep the app disabled until a signed iPhone build and an Android build pass the device checks above.
