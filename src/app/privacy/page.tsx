import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Privacy Policy — ClientFinder",
  description: "How ClientFinder collects, uses, and protects your data.",
}

const sections: { title: string; body: string[] }[] = [
  {
    title: "1. What we collect",
    body: [
      "Account data: your name, email address, and password hash. Profile data: the freelancer profile you fill in. Outreach data: leads you save, campaigns, templates, and messages you send. Mailbox data: the SMTP host, port, and username of mailboxes you connect — the password itself is encrypted at rest and never returned by our API. Usage data: basic product analytics and error logs.",
    ],
  },
  {
    title: "2. How we use it",
    body: [
      "To run the service: store your leads, send the emails you compose, schedule follow-ups, and show your pipeline. To keep the service safe: rate limiting, abuse detection, and audit logs. To support you: responding to support requests and, if you opt in, product updates. We do not sell your data or your prospects' data, and we do not use your outreach content to train models.",
    ],
  },
  {
    title: "3. Mailboxes you connect",
    body: [
      "When you connect an email account, we use those credentials only to send email on your behalf and to report delivery events. SMTP passwords are encrypted with AES-256-GCM using a key derived from server secrets; you can disconnect a mailbox at any time, which deletes its stored credentials.",
    ],
  },
  {
    title: "4. Subprocessors and transfers",
    body: [
      "We use vetted subprocessors to deliver the service: a hosting provider for the application, Paddle as merchant of record for payments, an email provider for password-reset mail, and an error-monitoring service. Each is bound by contract to process data only on our instructions. Where data crosses borders, we rely on standard contractual clauses or equivalent safeguards.",
    ],
  },
  {
    title: "5. Retention",
    body: [
      "We keep account data while your account is active and for a short backup window after deletion. Suppression-list entries are kept indefinitely even after you delete your account, because an opt-out must outlive the account that requested it. Audit logs are retained for 12 months.",
    ],
  },
  {
    title: "6. Your rights",
    body: [
      "Depending on where you live, you may have the right to access, correct, export, or delete your personal data, and to object to or restrict certain processing. You can export and delete your data from Settings, or contact us to exercise these rights. We respond within 30 days and never charge for a first request.",
    ],
  },
  {
    title: "7. Cookies",
    body: [
      "ClientFinder uses a single session cookie to keep you signed in. There are no third-party advertising or cross-site tracking cookies on the app.",
    ],
  },
  {
    title: "8. Security and contact",
    body: [
      "Data is transmitted over TLS, passwords are hashed with Argon2, mailbox credentials are encrypted at rest, and access to production data is limited and audited. No system is perfectly secure, but we design for defense in depth. Privacy questions can be sent through the contact details on the landing page.",
    ],
  },
]

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <p className="text-sm text-gray-500">
        <Link href="/" className="hover:text-gray-900">
          ← Back to home
        </Link>
      </p>
      <h1 className="mt-6 text-3xl font-extrabold tracking-tight text-gray-900">
        Privacy Policy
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
