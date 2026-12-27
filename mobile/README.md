# BLAZE CAFE mobile apps

This folder contains two separate Expo apps that connect to the existing BLAZE CAFE API:

- `customer-app` — customer sign-in, live menu, cart, checkout, profile and saved addresses, orders, and delivery status.
- `rider-app` — rider sign-in, online availability, timed offers, accept/decline, delivery status updates, and foreground location sharing.

## Run with Expo Go

Start the existing backend from `backend` with `npm run dev`. Start either app from its own folder:

```powershell
cd mobile/customer-app
npm run start
```

```powershell
cd mobile/rider-app
npm run start
```

Scan the QR code with Expo Go. When using a phone, set the app's API address to the computer's Wi-Fi IP, for example `http://192.168.1.20:5000/api`. `localhost` works only when the API and app run on the same device. Keep the phone and computer on the same network and allow the backend port through the computer firewall if needed.

## Current service boundaries

- Both apps use the existing API and database. No migration or database reset is needed.
- Customer payment choices include cash on delivery and the existing demo UPI/card methods. Demo methods do not collect real money.
- Customer and rider push alerts are opt-in. Each app needs its own configured native build.
- Rider offers refresh while the app is open. The 60-second countdown uses the assignment timestamp returned by the server.
- Rider location sharing defaults to foreground during an accepted delivery. Background sharing is optional per assignment and requires a new native Android or iOS build. Expo Go keeps foreground tracking.
- Riders can filter completed deliveries by day, week (Monday onward), month or all time. Dates use India time. Average pickup-to-delivery time covers the visible page and excludes missing or inconsistent timestamps.
- Rider location updates are saved to the existing `RiderLocation` table and can be viewed by the existing customer tracking endpoint.

Run `npm run lint` and `npm run typecheck` in either app to check its source.

## Customer order alerts

Link the customer app to its own EAS project with the correct Android and iOS identifiers.
Configure FCM and APNs in the build service and rebuild with the notifications plugin.
In Account, enable order alerts. Test with a second customer on another device. Place an
order, confirm and prepare it, then accept a rider offer and complete delivery. Verify the
owner receives each alert once and tapping opens Orders. Test cancellation on another
order, sign-out and opt-out. Unaccepted rider offers and GPS updates should stay silent.

The API keeps one device per customer in memory until login expiry. Reopen the app
after an API restart to restore registration. This is for a single server instance.
Repeated stages for the same order are suppressed for 24 hours in that process.
The API checks Expo tickets but does not track final delivery receipts or retry failed
sends automatically. Live Orders remains available without notification permission.

## Rider background GPS

Use a native development or release build with the updated backend. Accept a test delivery,
allow foreground location and choose Enable background sharing. Grant Always on iOS or
Allow all the time on Android. Switch to another app and move outdoors while a customer
checks the location timestamp. Confirm the Android service notification or iOS indicator.
Check Pause, foreground-only mode, sign-out and completion. Verify no more samples arrive
after each stop. Test with denied permissions and offline recovery too.

Sampling requests balanced accuracy, 30 metres and a 15-second Android interval.
The OS controls timing. Force-quitting can stop updates. The background grant expires
after six hours or at login expiry, whichever comes first. A fresh launch requires opt-in
again. Remote cancellation or expiry stops the task on the next callback or app refresh.
Offline samples are discarded. Use HTTPS for deployed builds.

## Rider delivery alerts

Link the rider app to its EAS project, set the registered Android and iOS application identifiers,
and configure FCM v1 and APNs through the project owner's build service. Follow the
[Expo setup guide](https://docs.expo.dev/push-notifications/push-notifications-setup/).
Rebuild the native app after adding the notifications plugin. Expo Go and web retain foreground polling.

On a test device, sign in, enable delivery alerts, go online and background the app.
Check both manual and automatic offers. Expect a new offer and one reminder around 30 seconds
if still pending. Acceptance or rejection should stop reminders. At 60 seconds verify expiry
and reassignment. Cancel another order from admin and verify the rider is notified and released.
Check sign-out and opt-out before switching riders. OS delivery can be delayed or suppressed.

This version uses one device per rider and one API instance. Registrations expire with the
rider session and reset on server restart. Reopen the app to register again. Push tickets
are checked at send time, but provider delivery receipts are not tracked. Use a persistent
device registry and shared event deduplication before scaling beyond one API process.
