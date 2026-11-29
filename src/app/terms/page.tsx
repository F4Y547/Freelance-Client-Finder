import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Terms of Service — ClientFinder",
  description: "The terms that govern your use of ClientFinder.",
}

const sections: { title: string; body: string[] }[] = [
  {
    title: "1. Using ClientFinder",
    body: [
      "ClientFinder helps freelancers discover potential clients and reach out to them by email. You must be at least 18 years old and able to enter into a binding contract to use the service. You are responsible for everything that happens under your account, including the emails you send through it.",
    ],
  },
  {
    title: "2. Acceptable use",
    body: [
      "You agree not to misuse the service. That means, among other things: you will not send outreach to people who have asked you to stop; you will not use purchased, harvested, or stolen contact lists; you will not send unlawful, deceptive, or abusive messages; and you will not attempt to disrupt or reverse engineer the service. Outreach can only be sent after you record that the recipient opted in to hear from you; marking a recipient as opted out adds their address to your suppression list. We may suspend accounts that put recipients, other users, or our sending infrastructure at risk.",
    ],
  },
  {
    title: "3. Emails you send",
    body: [
      "You are the sender of record for every email you dispatch through ClientFinder. You must comply with the CAN-SPAM Act, GDPR, and any other law that applies to your messages — including including a valid physical postal address and a working way for recipients to opt out. Every outreach email we deliver includes an unsubscribe link and a List-Unsubscribe header; once a recipient unsubscribes or hard-bounces, we suppress that address for you.",
    ],
  },
  {
    title: "4. Subscriptions and billing",
    body: [
      "Paid plans are billed in advance on a recurring monthly basis through Paddle, our merchant of record. You can cancel at any time; your plan stays active until the end of the current billing period, after which it reverts to the free plan. Prices may change with at least 30 days' notice. Fees already paid are non-refundable except as described in our Refund & Cancellation Policy or where required by law.",
    ],
  },
  {
    title: "5. Your content and data",
    body: [
      "You keep ownership of the leads, notes, and email content you put into ClientFinder. You give us only the licence needed to store that data and operate the service on your behalf — for example, connecting a mailbox to send the email you composed. We do not sell your data or your prospects' data.",
    ],
  },
  {
    title: "6. Accounts and termination",
    body: [
      "You may close your account at any time from Settings. We may suspend or terminate accounts that violate these terms, and will refund any prepaid fees for the unused portion of a billing period when we terminate without cause. Sections that by their nature should survive termination (such as billing history and disclaimers) will survive.",
    ],
  },
  {
    title: "7. Disclaimers and liability",
    body: [
      "ClientFinder is provided \"as is\" without warranties of any kind. We do not guarantee that lead data will be accurate, complete, or current, or that outreach will produce any particular result. To the maximum extent permitted by law, our aggregate liability is limited to the amount you paid us in the 12 months before the claim.",
    ],
  },
  {
    title: "8. Changes and contact",
    body: [
      "We may update these terms; material changes will be announced in the app or by email before they take effect. Questions about these terms can be sent through the contact details on the landing page.",
    ],
  },
]

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <p className="text-sm text-gray-500">
        <Link href="/" className="hover:text-gray-900">
          ← Back to home
        </Link>
      </p>
      <h1 className="mt-6 text-3xl font-extrabold tracking-tight text-gray-900">
        Terms of Service
      </h1>
      <p className="mt-3 text-sm text-gray-500">Last updated: October 2026</p>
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
