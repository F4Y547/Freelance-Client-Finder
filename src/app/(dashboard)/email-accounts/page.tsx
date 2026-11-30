"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { Card, CardContent } from "@/components/ui/card"
import { Button, buttonVariants } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { useToast } from "@/components/ui/toast"
import { Mail, Plus, Trash2, Star, CheckCircle, XCircle, Loader2, AlertTriangle, Send } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"

interface EmailAccount {
  id: string
  email: string
  provider: string
  isActive: boolean
  isDefault?: boolean
  createdAt: string
  smtpHost?: string | null
  smtpPort?: number | null
}

const GENERIC_HINT =
  "Enter the SMTP server your provider gives you. Gmail and Outlook need an app password (Google Account → Security → App passwords, or Microsoft → Security → Advanced security)."

const PROVIDER_PRESET: Record<"GMAIL" | "OUTLOOK", { host: string; port: number; secure: boolean; hint: string }> = {
  GMAIL: {
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    hint: "Gmail over SMTP needs an app password: Google Account → Security → 2-Step Verification → App passwords, then paste it below.",
  },
  OUTLOOK: {
    host: "smtp-mail.outlook.com",
    port: 587,
    secure: false,
    hint: "Outlook/Hotmail over SMTP: use your Microsoft account password, or an app password if two-factor authentication is on.",
  },
}

const EMPTY_FORM = {
  email: "",
  host: "",
  port: "587",
  secure: true,
  user: "",
  pass: "",
}

export default function EmailAccountsPage() {
  const { addToast } = useToast()
  const [accounts, setAccounts] = useState<EmailAccount[]>([])
  const [loading, setLoading] = useState(true)
  const [connecting, setConnecting] = useState(false)
  const [testingId, setTestingId] = useState<string | null>(null)
  const [smtpOpen, setSmtpOpen] = useState(false)
  const [smtpHint, setSmtpHint] = useState(GENERIC_HINT)
  const [smtpError, setSmtpError] = useState<string | null>(null)
  const [form, setForm] = useState({ ...EMPTY_FORM })
  const [loadError, setLoadError] = useState<string | null>(null)
  const [oauth, setOauth] = useState({ gmail: false, outlook: false })

  useEffect(() => {
    const timer = setTimeout(() => {
      fetch("/api/oauth/providers")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => data && setOauth({ gmail: !!data.gmail, outlook: !!data.outlook }))
        .catch(() => setOauth({ gmail: false, outlook: false }))
    }, 0)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    let cancelled = false
    fetch("/api/email-accounts")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => {
        if (!cancelled) {
          setAccounts(data.accounts || [])
          setLoadError(null)
        }
      })
      .catch(() => {
        // Never mask a failed load as "no accounts connected".
        if (!cancelled) setLoadError("Couldn't load your email accounts.")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function fetchAccounts() {
    try {
      const res = await fetch("/api/email-accounts")
      if (res.ok) {
        const data = await res.json()
        // Trust the server's isDefault flag; deriving it from array position
        // showed the wrong badge after the list order changed.
        const mapped = [...data.accounts].sort(
          (a: EmailAccount, b: EmailAccount) => Number(b.isDefault) - Number(a.isDefault)
        )
        setAccounts(mapped)
      }
    } catch {
      addToast({ title: "Failed to load accounts", variant: "error" })
    } finally {
      setLoading(false)
    }
  }

  function openSmtpDialog(preset: "GMAIL" | "OUTLOOK" | null) {
    setSmtpError(null)
    if (preset) {
      const p = PROVIDER_PRESET[preset]
      setForm({ ...EMPTY_FORM, host: p.host, port: String(p.port), secure: p.secure, user: form.user })
      setSmtpHint(p.hint)
    } else {
      setForm({ ...EMPTY_FORM })
      setSmtpHint(GENERIC_HINT)
    }
    setSmtpOpen(true)
  }

  function handleDialogClose() {
    setSmtpOpen(false)
    setSmtpError(null)
    setForm({ ...EMPTY_FORM })
    setSmtpHint(GENERIC_HINT)
  }

  async function handleSmtpSubmit() {
    setSmtpError(null)
    if (!form.email.trim() || !form.host.trim() || !form.pass) {
      addToast({ title: "Email, server and password are required", variant: "error" })
      return
    }

    setConnecting(true)
    try {
      const res = await fetch("/api/email-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "SMTP",
          email: form.email.trim(),
          host: form.host.trim(),
          port: Number(form.port) || 587,
          secure: form.secure,
          user: form.user.trim() || "",
          pass: form.pass,
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        const message = data?.error || "Failed to connect mailbox"
        // Inline as well as toasted: the toast renders behind the dialog's
        // backdrop, so the dialog itself has to carry the reason.
        setSmtpError(message)
        addToast({ title: message, variant: "error" })
        return
      }
      addToast({ title: "Mailbox connected", variant: "success" })
      handleDialogClose()
      await fetchAccounts()
    } catch {
      const message = "Failed to connect mailbox"
      setSmtpError(message)
      addToast({ title: message, variant: "error" })
    } finally {
      setConnecting(false)
    }
  }

  async function handleSendTest(id: string) {
    setTestingId(id)
    try {
      const res = await fetch(`/api/email-accounts/${id}/test`, { method: "POST" })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Test send failed", variant: "error" })
        return
      }
      addToast({ title: "Test email sent — check that mailbox's inbox", variant: "success" })
    } catch {
      addToast({ title: "Test send failed", variant: "error" })
    } finally {
      setTestingId(null)
    }
  }

  async function setDefault(id: string) {
    try {
      const res = await fetch(`/api/email-accounts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isDefault: true }),
      })
      if (res.ok) {
        setAccounts((prev) =>
          prev.map((acc) => ({ ...acc, isDefault: acc.id === id }))
        )
        addToast({ title: "Default account updated", variant: "success" })
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to update default", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to update default", variant: "error" })
    }
  }

  async function disconnectAccount(id: string) {
    try {
      const res = await fetch(`/api/email-accounts/${id}`, { method: "DELETE" })
      if (res.ok) {
        setAccounts((prev) => prev.filter((acc) => acc.id !== id))
        addToast({ title: "Account disconnected", variant: "success" })
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to disconnect", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to disconnect", variant: "error" })
    }
  }

  function getProviderIcon(provider: string) {
    return provider === "GMAIL" ? (
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-red-100">
        <Mail className="h-5 w-5 text-red-600" />
      </div>
    ) : (
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100">
        <Mail className="h-5 w-5 text-blue-600" />
      </div>
    )
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-40 rounded bg-gray-200" />
        <div className="h-4 w-64 rounded bg-gray-200" />
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-gray-200" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Email Accounts</h1>
          <p className="text-gray-500">Connect a mailbox to send outreach emails through your own provider.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => openSmtpDialog(null)} disabled={connecting}>
            <Plus className="mr-2 h-4 w-4" />
            Connect mailbox
          </Button>
          <Button variant="outline" onClick={() => openSmtpDialog("GMAIL")} disabled={connecting}>
            Gmail
          </Button>
          <Button variant="outline" onClick={() => openSmtpDialog("OUTLOOK")} disabled={connecting}>
            Outlook (SMTP)
          </Button>
          {oauth.gmail && (
            <Link href="/api/auth/oauth/gmail" className={buttonVariants({ variant: "secondary" })}>
              Connect Gmail
            </Link>
          )}
          {oauth.outlook && (
            <Link href="/api/auth/oauth/outlook" className={buttonVariants({ variant: "secondary" })}>
              Connect Outlook
            </Link>
          )}
        </div>
      </div>

      {loadError ? (
        <Card className="border-red-200">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <AlertTriangle className="mb-4 h-10 w-10 text-red-400" />
            <p className="text-lg font-medium text-gray-700" role="alert">
              {loadError}
            </p>
            <p className="mt-1 text-sm text-gray-500">
              Your accounts were not loaded, so nothing below is accurate. Reload the page to try again.
            </p>
          </CardContent>
        </Card>
      ) : accounts.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Mail className="mb-4 h-12 w-12 text-gray-300" />
            <p className="text-lg font-medium text-gray-900">No email accounts connected</p>
            <p className="mt-1 text-sm text-gray-500">
              Connect a Gmail, Outlook or custom SMTP mailbox to start sending outreach emails.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {accounts.map((account) => (
            <Card key={account.id}>
              <CardContent className="flex items-center justify-between p-6">
                <div className="flex items-center gap-4">
                  {getProviderIcon(account.provider)}
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-gray-900">{account.email}</p>
                      {account.isDefault && <Badge variant="default">Default</Badge>}
                    </div>
                    <div className="flex items-center gap-3 mt-1">
                      <Badge variant="secondary">{account.provider}</Badge>
                      <span className="flex items-center gap-1 text-sm text-gray-500">
                        {account.isActive ? (
                          <><CheckCircle className="h-3 w-3 text-green-500" /> Active</>
                        ) : (
                          <><XCircle className="h-3 w-3 text-gray-400" /> Inactive</>
                        )}
                      </span>
                      {account.smtpHost && (
                        <span className="text-sm text-gray-400">
                          {account.smtpHost}
                          {account.smtpPort ? `:${account.smtpPort}` : ""}
                        </span>
                      )}
                      <span className="text-sm text-gray-400">
                        Connected {new Date(account.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {account.smtpHost && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleSendTest(account.id)}
                      disabled={testingId === account.id}
                    >
                      {testingId === account.id ? (
                        <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="mr-1 h-4 w-4" />
                      )}
                      Send test
                    </Button>
                  )}
                  {!account.isDefault && (
                    <Button variant="ghost" size="sm" onClick={() => setDefault(account.id)}>
                      <Star className="mr-1 h-4 w-4" />
                      Set Default
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => disconnectAccount(account.id)}>
                    <Trash2 className="mr-1 h-4 w-4" />
                    Disconnect
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={smtpOpen} onOpenChange={(open) => !open && handleDialogClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Connect a mailbox</DialogTitle>
            <DialogDescription>{smtpHint}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="smtp-email">Email address</Label>
              <Input
                id="smtp-email"
                type="email"
                placeholder="you@company.com"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="smtp-host">SMTP server</Label>
                <Input
                  id="smtp-host"
                  placeholder="smtp.provider.com"
                  value={form.host}
                  onChange={(e) => setForm((f) => ({ ...f, host: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="smtp-port">Port</Label>
                <Input
                  id="smtp-port"
                  inputMode="numeric"
                  placeholder="587"
                  value={form.port}
                  onChange={(e) => setForm((f) => ({ ...f, port: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="smtp-user">Username</Label>
              <Input
                id="smtp-user"
                placeholder="Usually your full email address"
                value={form.user}
                onChange={(e) => setForm((f) => ({ ...f, user: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="smtp-pass">Password</Label>
              <Input
                id="smtp-pass"
                type="password"
                placeholder="Password or app password"
                value={form.pass}
                onChange={(e) => setForm((f) => ({ ...f, pass: e.target.value }))}
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="smtp-secure"
                checked={form.secure}
                onCheckedChange={(checked) => setForm((f) => ({ ...f, secure: checked === true }))}
              />
              <Label htmlFor="smtp-secure">Use TLS (port 465 uses SSL automatically)</Label>
            </div>
            {smtpError && (
              <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {smtpError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={handleDialogClose}>
                Cancel
              </Button>
              <Button onClick={handleSmtpSubmit} disabled={connecting}>
                {connecting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Connect
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
