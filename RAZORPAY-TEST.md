# Razorpay sandbox

The separate **Test Razorpay** button tests the current cart without making a food order.
Normal checkout still uses the existing demo or cash options. No database changes are needed.

Use only Razorpay Test Mode. In the backend's private runtime configuration set
`RAZORPAY_TEST_KEY_ID` and `RAZORPAY_TEST_KEY_SECRET` using the matching test pair,
then restart the backend. Never put credentials in frontend files, commits, logs or chat.
The test ID must begin with `rzp_test_`. The option stays hidden when configuration is absent.
No live key is supported.

Sign in, add a product, select delivery with a saved address or pickup, then choose
**Test Razorpay**. Use [Razorpay test data](https://razorpay.com/docs/payments/payments/test-card-details/).
The website uses Standard Checkout. Android and iOS require rebuilding the customer
app with the native SDK. Expo Go does not include this module. Use the website for web tests.

The server calculates the total, creates an INR test order and checks the signature,
ownership, amount and captured status. Configure test auto-capture. A receipt is temporary,
not part of cafe payment history. Unconfirmed payments do not place an order. Pending
tests expire after 15 minutes or when the single API process restarts.

This sandbox does not provide live settlement, webhook reconciliation, refunds or
production order fulfillment. Test transactions never clear the cart or reserve stock.
The separate Place order button follows the existing cafe workflow.

Run `npm run build` and `node --test test/*.test.mjs` in backend to check simulated responses.
