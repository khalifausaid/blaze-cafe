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
- Customer push notifications and rider push notifications are not connected.
- Rider offers refresh while the app is open. The 60-second countdown uses the assignment timestamp returned by the server.
- Rider location sharing asks for foreground permission and runs only while the app is open with an active assignment. Background tracking requires a development build and additional platform setup; it is not claimed here.
- Riders can filter completed deliveries by day, week (Monday onward), month or all time. Dates use India time. Average pickup-to-delivery time covers the visible page and excludes missing or inconsistent timestamps.
- Rider location updates are saved to the existing `RiderLocation` table and can be viewed by the existing customer tracking endpoint.

Run `npm run lint` and `npm run typecheck` in either app to check its source.
