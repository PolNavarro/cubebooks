# Stripe payments and project invoice series

The integration starts disabled. A verified payment can create **one unnumbered draft**.
It never issues or emails invoices, records a bank reconciliation, makes a charge or issues a refund.
No Stripe account API key is required. The panel stores the webhook signing secret encrypted.

## Set up the invoice series

1. Sign in as an administrator of a business organization. Open **Settings → Taxes and series**
   (`/settings/impuestos`). In **Number series**, add the missing activity series and confirm.
   The same operation is available to an administrator via `POST /api/catalog/series/invoice-presets`.
2. Set the preferred invoice series in the contact's preferences for a service customer, or in the
   project settings for a shop. Each shop needs an active, billable project with its own selected
   series and matching currency. Create separate projects for different settlement currencies.
3. Check each contact, tax and currency. No real contacts or tax rules are installed by these presets.
   Set up the required tax rates in the catalog before importing orders.

| Suggested use | First number for a new series issued in 2027 |
|---|---|
| Technical support and systems administration | `IT-2027-0001` |
| Community store | `NWN-2027-0001` |
| Game server store | `SMP-2027-0001` |
| Web hosting | `HST-2027-0001` |

The preset operation preserves existing counters and defaults. An incompatible prefix stops the
whole operation. The issue date selects the year. Each counter advances independently at issue time.
Creating a draft or changing a preference consumes no numbers. A series in use keeps its prefix,
format, counter and annual reset policy.

Ordinary invoice drafts use the explicit choice, then the project's series, the customer's series
and finally the organization default. Credit notes have a separate selector. Billing approved
hours or milestones uses the project's preference. For a fixed monthly fee, create a recurring
invoice template, review the customer's suggested series and leave automatic issue off for drafts.
Existing templates retain their selected series.

## Connect Stripe

1. Start in a **separate test organization** with test projects and contacts. Test mode creates
   ordinary drafts in the selected organization. Keep test data out of the production organization.
2. Under **Settings → Taxes and series → Stripe**, copy the webhook URL. It includes the organization
   ID. Register that exact HTTPS URL as a [Stripe snapshot webhook destination](https://docs.stripe.com/webhooks).
   For one-time [Checkout and Payment Links](https://docs.stripe.com/payment-links/post-payment),
   select only `checkout.session.completed` and `checkout.session.async_payment_succeeded`.
   A completed session with an unpaid status waits for a successful payment notification.
3. Paste that destination's `whsec_` signing secret into the CubeBooks panel. Enable reception
   and save. Leave live mode off for test events. Each organization has one active mode and
   one signing secret. Saving with an empty secret keeps the existing value.
4. Complete a test payment. Confirm that one draft or one pending payment appears. Resend the
   same event in Stripe and check that the count stays unchanged. For production, repeat setup
   with the production organization, live destination, live signing secret and live mode enabled.

New webhook configurations accept only these two [Checkout events](https://docs.stripe.com/api/events/types).
The **Other Stripe integrations** switch enables the additional flows below. Configurations that
already had a signing secret before this update keep their previous event coverage until edited.

| Flow | Subscribe to | Routing metadata |
|---|---|---|
| One-time Checkout or a Payment Link | `checkout.session.completed` and `checkout.session.async_payment_succeeded` | On the Checkout Session |
| Recurring subscription | `invoice.payment_succeeded` | On the subscription, optionally overridden on the invoice |
| Independent PaymentIntent | `payment_intent.succeeded` | On the PaymentIntent, with `cubebooks_source=direct` |

Only mark independent PaymentIntents as direct. Checkout subscription sessions are ignored so that
the subscription invoice drives billing. Unpaid sessions, zero amounts and incomplete subscription
payments are skipped. Keep partially funded or mixed external settlements under manual review.
The webhook handles EUR, USD, GBP, CHF, CAD, AUD and MXN. Unsupported paid currencies return HTTP 422.
Inspect delivery errors in Stripe before retrying. The receiver expects a signed snapshot and
rejects invalid signatures or the wrong live/test mode. Disabling intake returns HTTP 404.

## Choose between manual review and automatic drafts

**Without routing metadata**, eligible payments wait in the Stripe panel. Review the reference,
customer, project, tax included in the payment and line description. Create a draft or dismiss the
payment. Dismissal is recorded permanently for retries and has no effect on Stripe. The oldest
100 pending payments in the selected mode appear first. Refresh after working through them.

**For automatic drafts**, set the following [metadata](https://docs.stripe.com/metadata)
on the server that creates the payment. Replace the sample IDs with CubeBooks UUIDs.
Use trusted server-side mappings. Do not copy IDs directly from a buyer's form.

```json
{
  "cubebooks_project_id": "00000000-0000-4000-8000-000000000001",
  "cubebooks_contact_id": "00000000-0000-4000-8000-000000000002",
  "cubebooks_tax_id": "00000000-0000-4000-8000-000000000003",
  "cubebooks_description": "Monthly web hosting"
}
```

For one-time Checkout, use the session's top-level `metadata`. For subscription Checkout,
use `subscription_data.metadata` and enable the additional flows. CubeBooks never guesses a
customer from their email. The description is optional and defaults to the Stripe reference.
Lookup tools include `cubebooks_projects_list`, `cubebooks_contacts_list` and
`cubebooks_catalog_list` with `kind=taxes`.

### Shared Payment Links

Stripe [copies the link's metadata into each new Checkout Session](https://docs.stripe.com/metadata).
For a reusable link, set `cubebooks_project_id`, `cubebooks_tax_id` and `cubebooks_description`
when they apply to all buyers. Leave the customer unset. The pending payment shows the link ID
and suggests the valid project, tax and description. Select the buyer explicitly when reviewing it.
Two people paying through the same link create two separate receipts.

CubeBooks ignores a fixed contact on a Payment Link by default. For a private link dedicated
to one customer, automatic drafts require both `cubebooks_contact_id` and the metadata entry
`cubebooks_fixed_customer` set to the string `true`. Never use this flag for a shared link.

The importer generates **one line with one tax** from the gross payment. The existing invoice
calculator checks the total after rounding. Missing or invalid references, a project that cannot
be billed, or an amount mismatch leave a pending payment. Use the gateway below for multi-rate
orders. Refunds, disputes and credit notes require separate review.

Receipts are unique per organization and mode by both payment reference and Checkout Session ID.
This keeps retries from duplicating a draft when only one delivery includes a PaymentIntent.
The link ID identifies the store link and can occur on many purchases. Deleting a draft or
dismissing a payment preserves the receipt. A conflicting amount or currency returns HTTP 409.
Receipts retain payment identifiers, amount, currency, mode, status and an optional draft link.
Review suggestions are cleared on assignment or dismissal. Raw Stripe events and card data
are never stored by this integration.

## Use another payment gateway

The [MCP endpoint](mcp.md) accepts the same project order independently of Stripe. Authorize a
dedicated OAuth client for the business organization with **only** `orders:write` and an accountant
or administrator membership. This scope grants draft intake across the organization's eligible
projects. It grants no catalog browsing, invoice issue or email delivery. Keep tokens server-side.

Send a JSON-RPC call to `POST /api/mcp` with an OAuth bearer token. Use an opaque, stable
`external_id` for each purchase. Here the example tax ID represents a sample 10% rate.

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "cubebooks_project_order_draft",
    "arguments": {
      "project_id": "00000000-0000-4000-8000-000000000001",
      "external_id": "shop:order-42",
      "contact_id": "00000000-0000-4000-8000-000000000002",
      "currency": "EUR",
      "expected_total": "11.00",
      "lines": [
        {
          "description": "Web hosting",
          "qty": "1",
          "unit_price": "10.00",
          "tax_id": "00000000-0000-4000-8000-000000000003"
        }
      ]
    }
  }
}
```

Check `result.isError` before reading the JSON in `result.content[0].text`. A successful
response contains `invoice_id` and `created`. A retry with the same project, key and payload
returns the original ID with `created=false`. A changed payload or a deleted draft produces
a conflict. Use a single delivery path for each order when cutting over from Stripe.

The browser-session REST equivalent is `POST /api/projects/{project_id}/billing/orders`.
Send the `arguments` object without `project_id`. Each order supports 1–100 lines with net unit
prices, positive quantities and an explicit tax ID. Send money as decimal strings and supply
the gross `expected_total` in the project currency. Neither endpoint accepts an issue flag.
