"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useToast } from "@/components/ui/toast"
import {
  User,
  Bell,
  Shield,
  CreditCard,
  Mail,
  Trash2,
  Plus,
  Save,
  AlertTriangle,
} from "lucide-react"

export default function SettingsPage() {
  const { addToast } = useToast()
  const router = useRouter()
  const [user, setUser] = useState<{ id: string; email: string; name: string | null } | null>(null)
  const [loading, setLoading] = useState(true)
  const [displayName, setDisplayName] = useState("")
  const [saving, setSaving] = useState(false)
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [deletePassword, setDeletePassword] = useState("")
  const [deleteConfirm, setDeleteConfirm] = useState("")
  const [deleting, setDeleting] = useState(false)
  const [planName, setPlanName] = useState("FREE")
  const [notificationPrefs, setNotificationPrefs] = useState<Record<string, boolean>>({})
  const [followUpLoading, setFollowUpLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  // Separate error for the settings fetch: a successful settings load must not
  // wipe out a failed account load (or vice versa), or the page renders
  // editable with blank account data.
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [followUpSaving, setFollowUpSaving] = useState(false)
  const [autoFollowUp, setAutoFollowUp] = useState(false)
  const [followUpDelay1, setFollowUpDelay1] = useState(3)
  const [followUpDelay2, setFollowUpDelay2] = useState(7)
  const [followUpDelay3, setFollowUpDelay3] = useState(14)
  const [dailySendLimit, setDailySendLimit] = useState(50)
  const [sendingWindowStart, setSendingWindowStart] = useState("09:00")
  const [sendingWindowEnd, setSendingWindowEnd] = useState("17:00")

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/auth/me")
        if (!res.ok) {
          setLoadError(
            res.status === 401
              ? "Your session has expired. Please sign in again."
              : "Couldn't load your account."
          )
          return
        }
        const data = await res.json()
        setLoadError(null)
        if (data.user) {
          setUser(data.user)
          setDisplayName(data.user.name || "")
        }
      } catch {
        setLoadError("Couldn't load your account. Check your connection and try again.")
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  useEffect(() => {
    fetch("/api/billing")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.subscription?.plan?.name) setPlanName(data.subscription.plan.name)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    async function loadSettings() {
      try {
        const res = await fetch("/api/settings")
        if (!res.ok) {
          setSettingsError(
            res.status === 401
              ? "Your session has expired. Please sign in again."
              : "Couldn't load your settings."
          )
          return
        }
        const data = await res.json()
        setSettingsError(null)
        const settings = data.settings ?? {}
        const delays = Array.isArray(settings.followUpDelays) ? settings.followUpDelays : []
        setAutoFollowUp(settings.enableAutoFollowUp ?? true)
        setFollowUpDelay1(delays[0] ?? 3)
        setFollowUpDelay2(delays[1] ?? 7)
        setFollowUpDelay3(delays[2] ?? 14)
        setDailySendLimit(settings.dailySendLimit ?? 50)
        setSendingWindowStart(settings.sendingStartTime ?? "09:00")
        setSendingWindowEnd(settings.sendingEndTime ?? "17:00")
        setNotificationPrefs(settings.notificationPrefs ?? {})
      } catch {
        setSettingsError("Couldn't load your settings. Check your connection and try again.")
      } finally {
        setFollowUpLoading(false)
      }
    }
    loadSettings()
  }, [])

  async function handleSaveFollowUp() {
    setFollowUpSaving(true)
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enableAutoFollowUp: autoFollowUp,
          followUpDelays: [followUpDelay1, followUpDelay2, followUpDelay3],
          dailySendLimit,
          sendingStartTime: sendingWindowStart,
          sendingEndTime: sendingWindowEnd,
        }),
      })
      if (res.ok) {
        addToast({ title: "Follow-up settings saved", variant: "success" })
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to save settings", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to save settings", variant: "error" })
    } finally {
      setFollowUpSaving(false)
    }
  }

  async function handleNotificationToggle(key: string, value: boolean) {
    const next = { ...notificationPrefs, [key]: value }
    setNotificationPrefs(next)
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationPrefs: next }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        setNotificationPrefs(notificationPrefs)
        addToast({ title: data?.error || "Couldn't save notification preference", variant: "error" })
      }
    } catch {
      setNotificationPrefs(notificationPrefs)
      addToast({ title: "Couldn't save notification preference", variant: "error" })
    }
  }

  async function handleSaveProfile() {
    setSaving(true)
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName }),
      })
      if (res.ok) {
        addToast({ title: "Profile updated", variant: "success" })
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to update", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to update", variant: "error" })
    } finally {
      setSaving(false)
    }
  }

  async function handlePasswordReset() {
    if (newPassword !== confirmPassword) {
      addToast({ title: "Passwords don't match", variant: "error" })
      return
    }
    if (newPassword.length < 8) {
      addToast({ title: "Password must be at least 8 characters", variant: "error" })
      return
    }
    setPasswordSaving(true)
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        addToast({ title: data?.error || "Failed to update password", variant: "error" })
        return
      }
      addToast({ title: "Password updated. Please sign in again.", variant: "success" })
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      router.push("/login")
      router.refresh()
    } catch {
      addToast({ title: "Failed to update password", variant: "error" })
    } finally {
      setPasswordSaving(false)
    }
  }

  async function handleDeleteAccount() {
    if (!window.confirm("Permanently delete your account and all of its data? This cannot be undone.")) return
    setDeleting(true)
    try {
      const res = await fetch("/api/auth/delete-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: deletePassword, confirmation: deleteConfirm }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        addToast({ title: data?.error || "Failed to delete account", variant: "error" })
        return
      }
      router.push("/")
      router.refresh()
    } catch {
      addToast({ title: "Failed to delete account", variant: "error" })
    } finally {
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-32 rounded bg-gray-200" />
        <div className="h-64 rounded bg-gray-200" />
      </div>
    )
  }

  const pageError = loadError ?? settingsError
  if (pageError) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
          <p className="text-gray-500">Manage your account settings</p>
        </div>
        <Card className="border-red-200">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <AlertTriangle className="h-10 w-10 text-red-400" />
            <p className="mt-2 text-lg font-medium text-gray-700" role="alert">
              {pageError}
            </p>
            <p className="mt-1 text-sm text-gray-500">
              Your settings were not loaded, so they cannot be changed safely. Reload the page to try
              again.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="text-gray-500">Manage your account settings</p>
      </div>

      <Tabs defaultValue="account">
        <TabsList>
          <TabsTrigger value="account">
            <User className="mr-2 h-4 w-4" />
            Account
          </TabsTrigger>
          <TabsTrigger value="notifications">
            <Bell className="mr-2 h-4 w-4" />
            Notifications
          </TabsTrigger>
          <TabsTrigger value="security">
            <Shield className="mr-2 h-4 w-4" />
            Security
          </TabsTrigger>
          <TabsTrigger value="email">
            <Mail className="mr-2 h-4 w-4" />
            Email
          </TabsTrigger>
          <TabsTrigger value="billing">
            <CreditCard className="mr-2 h-4 w-4" />
            Billing
          </TabsTrigger>
        </TabsList>

        <TabsContent value="account" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Account Settings</CardTitle>
              <CardDescription>Manage your account preferences</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="settings-email">Email</Label>
                <Input id="settings-email" aria-label="Email" value={user?.email || ""} disabled />
                <p className="text-xs text-gray-400">Email cannot be changed</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="settings-display-name">Display Name</Label>
                <Input id="settings-display-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Your name" />
              </div>
              <Button onClick={handleSaveProfile} disabled={saving}>
                <Save className="mr-2 h-4 w-4" />
                {saving ? "Saving..." : "Save Changes"}
              </Button>
            </CardContent>
          </Card>
          <Card className="border-red-200">
            <CardHeader>
              <CardTitle className="text-red-600">Danger Zone</CardTitle>
              <CardDescription>Irreversible actions</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-gray-600">
                Deleting your account removes your leads, campaigns, outreach and imported prospects.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="delete-password">Current password</Label>
                  <Input
                    id="delete-password"
                    type="password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="delete-confirm">Type DELETE to confirm</Label>
                  <Input
                    id="delete-confirm"
                    value={deleteConfirm}
                    onChange={(e) => setDeleteConfirm(e.target.value)}
                    placeholder="DELETE"
                  />
                </div>
              </div>
              <Button
                variant="destructive"
                onClick={handleDeleteAccount}
                disabled={deleting || !deletePassword || deleteConfirm !== "DELETE"}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                {deleting ? "Deleting..." : "Delete Account"}
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Notification Preferences</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {[
                { key: "NEW_LEAD", label: "New high-value lead", description: "Get notified when a hot lead is found" },
                { key: "SEARCH_COMPLETED", label: "Search completed", description: "When a business search finishes" },
                { key: "DRAFT_READY", label: "Outreach draft ready", description: "AI-generated email is ready for review" },
                { key: "REPLY_DETECTED", label: "Reply detected", description: "When a contact replies to your email" },
                { key: "FOLLOW_UP_DUE", label: "Follow-up due", description: "Reminder for scheduled follow-ups" },
              ].map((item) => (
                <div key={item.key} className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <p className="font-medium">{item.label}</p>
                    <p className="text-sm text-gray-500">{item.description}</p>
                  </div>
                  <Switch
                    checked={notificationPrefs[item.key] !== false}
                    onCheckedChange={(value) => handleNotificationToggle(item.key, value)}
                    aria-label={`Notifications: ${item.label}`}
                  />
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Change Password</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="settings-current-password">Current Password</Label>
                <Input id="settings-current-password" type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="••••••••" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="settings-new-password">New Password</Label>
                <Input id="settings-new-password" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="••••••••" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="settings-confirm-password">Confirm New Password</Label>
                <Input id="settings-confirm-password" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="••••••••" />
              </div>
              <Button onClick={handlePasswordReset} disabled={passwordSaving}>
                {passwordSaving ? "Updating..." : "Update Password"}
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="email" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Email Accounts</CardTitle>
              <CardDescription>Connect your email for sending outreach</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-gray-600">
                Connect your own SMTP mailbox to send outreach from your address. Gmail and Outlook
                OAuth are not supported yet.
              </p>
              <Link href="/email-accounts" className={buttonVariants({ variant: "outline" })}>
                <Plus className="mr-2 h-4 w-4" />
                Manage Email Accounts
              </Link>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="billing" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Current Plan</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between rounded-lg bg-blue-50 p-4">
                <div>
                  <p className="font-semibold text-blue-900">{planName} Plan</p>
                  <p className="text-sm text-blue-700">
                    {planName === "FREE" ? "10 searches/day · 50 leads/day · 5 AI drafts/day" : "Higher discovery, lead and AI limits"}
                  </p>
                </div>
                <Link href="/billing" className={buttonVariants({ variant: "default" })}>
                  Manage Plan
                </Link>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Card>
        <CardHeader>
          <CardTitle>Follow-Up Automation</CardTitle>
          <CardDescription>Configure automated follow-up emails</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {followUpLoading ? (
            <div className="space-y-4">
              <div className="h-10 w-full rounded bg-gray-200" />
              <div className="h-10 w-full rounded bg-gray-200" />
              <div className="h-10 w-full rounded bg-gray-200" />
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <p className="font-medium">Enable Auto Follow-Up</p>
                  <p className="text-sm text-gray-500">Automatically send follow-up emails on schedule</p>
                </div>
                <Switch checked={autoFollowUp} onCheckedChange={setAutoFollowUp} aria-label="Enable Auto Follow-Up" />
              </div>

              <div className="space-y-2">
                <Label id="follow-up-delays-label">Follow-Up Delays (days)</Label>
                <div className="grid grid-cols-3 gap-4" aria-labelledby="follow-up-delays-label">
                  <div className="space-y-1">
                    <p className="text-xs text-gray-500">1st Follow-Up</p>
                    <Input type="number" min={1} max={30} aria-label="1st Follow-Up delay in days" value={followUpDelay1} onChange={(e) => setFollowUpDelay1(Number(e.target.value))} />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs text-gray-500">2nd Follow-Up</p>
                    <Input type="number" min={1} max={30} aria-label="2nd Follow-Up delay in days" value={followUpDelay2} onChange={(e) => setFollowUpDelay2(Number(e.target.value))} />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs text-gray-500">3rd Follow-Up</p>
                    <Input type="number" min={1} max={30} aria-label="3rd Follow-Up delay in days" value={followUpDelay3} onChange={(e) => setFollowUpDelay3(Number(e.target.value))} />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="daily-send-limit">Daily Send Limit</Label>
                <Input id="daily-send-limit" type="number" min={1} max={500} aria-label="Daily send limit" value={dailySendLimit} onChange={(e) => setDailySendLimit(Number(e.target.value))} />
              </div>

              <div className="space-y-2">
                <Label id="sending-window-label">Sending Window</Label>
                <div className="grid grid-cols-2 gap-4" aria-labelledby="sending-window-label">
                  <div className="space-y-1">
                    <p className="text-xs text-gray-500">Start Time</p>
                    <Input type="time" aria-label="Sending window start time" value={sendingWindowStart} onChange={(e) => setSendingWindowStart(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs text-gray-500">End Time</p>
                    <Input type="time" aria-label="Sending window end time" value={sendingWindowEnd} onChange={(e) => setSendingWindowEnd(e.target.value)} />
                  </div>
                </div>
              </div>

              <Button onClick={handleSaveFollowUp} disabled={followUpSaving}>
                <Save className="mr-2 h-4 w-4" />
                {followUpSaving ? "Saving..." : "Save Follow-Up Settings"}
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

