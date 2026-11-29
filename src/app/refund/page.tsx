import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Refund & Cancellation Policy — ClientFinder",
  description: "How cancellations and refunds work for ClientFinder subscriptions.",
}

const sections: { title: string; body: string[] }[] = [
  {
    title: "1. Cancelling your subscription",
    body: [
      "You can cancel your ClientFinder subscription at any time from the Billing page in your account. Cancelling stops future charges; your paid features stay available until the end of the billing period you have already paid for. After that, your account moves to the Free plan automatically.",
    ],
  },
  {
    title: "2. Refund window",
    body: [
      "If you are not satisfied with a paid plan, you can request a refund within 14 days of your first purchase, provided you have not sent outreach on that plan. To request a refund, email support@clientfinder.online with your account email and the invoice number. We review requests within five business days.",
    ],
  },
  {
    title: "3. Renewals and partial periods",
    body: [
      "Subscriptions renew monthly at the price shown on the pricing page and in your Paddle receipt. We do not refund unused portions of a billing period after a renewal, except where required by law or where we terminated your account without cause. Paddle processes payments and issues receipts; your bank or card statement will show Paddle as the merchant.",
    ],
  },
  {
    title: "4. Failed payments and chargebacks",
    body: [
      "If a payment fails, Paddle retries collection according to its dunning schedule and may pause access until payment succeeds. If you believe a charge is incorrect, contact us first so we can resolve it. Chargebacks started without contacting us may result in account suspension while the dispute is reviewed.",
    ],
  },
  {
    title: "5. Free plan and one-time charges",
    body: [
      "The Free plan has no charge and therefore no refund. ClientFinder currently does not sell one-time products; all paid plans are recurring monthly subscriptions.",
    ],
  },
  {
    title: "6. Changes to this policy",
    body: [
      "We may update this policy from time to time. The version published on this page applies to purchases made after its last-updated date. Questions about refunds or cancellations can be sent to support@clientfinder.online.",
    ],
  },
]

export default function RefundPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <p className="text-sm text-gray-500">
        <Link href="/" className="hover:text-gray-900">
          ← Back to home
        </Link>
      </p>
      <h1 className="mt-6 text-3xl font-extrabold tracking-tight text-gray-900">
        Refund &amp; Cancellation Policy
      </h1>
      <p className="mt-3 text-sm text-gray-500">Last updated: November 2026</p>
      <div className="mt-8 space-y-8">
        {sections.map((section) => (
          <section key={section.title}>
            <h2 className="text-lg font-semibold text-gray-900">{section.title}</h2>
            {section.body.map((paragraph) => (
              <p key={paragraph} className="mt-2 text-sm leading-6 text-gray-700">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </div>
    </main>
  )
}
