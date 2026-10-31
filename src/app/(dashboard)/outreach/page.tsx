"use client"
import { useEffect, useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/components/ui/toast"
import {
  Mail,
  Eye,
  Trash2,
  Plus,
  BarChart,
  AlertTriangle,
} from "lucide-react"

interface Template {
  id: string
  name: string
  type: string
  subject: string
  body: string
  isActive: boolean
  createdAt: string
}

interface TemplateAnalytics {
  templateId: string
  name: string
  type: string
  sent: number
  opened: number
  openRate: number
  replied: number
  replyRate: number
}

const TYPE_COLORS: Record<string, string> = {
  INITIAL: "bg-blue-100 text-blue-800",
  FOLLOWUP_1: "bg-yellow-100 text-yellow-800",
  FOLLOWUP_2: "bg-orange-100 text-orange-800",
  MEETING: "bg-green-100 text-green-800",
  PORTFOLIO: "bg-purple-100 text-purple-800",
  AUDIT: "bg-cyan-100 text-cyan-800",
  REDESIGN: "bg-pink-100 text-pink-800",
  SEO: "bg-emerald-100 text-emerald-800",
}

export default function OutreachPage() {
  const { addToast } = useToast()
  const [templates, setTemplates] = useState<Template[]>([])
  const [loading, setLoading] = useState(true)
const [creating, setCreating] = useState(false)
const [loadError, setLoadError] = useState<string | null>(null)
  const [showCreateDialog, setShowCreateDialog] = useState(false)
  const [previewTemplate, setPreviewTemplate] = useState<Template | null>(null)
  const [selectedTab, setSelectedTab] = useState("all")
  const [form, setForm] = useState({ name: "", type: "INITIAL", subject: "", body: "" })
  const [analytics, setAnalytics] = useState<TemplateAnalytics[]>([])
  const [analyticsLoading, setAnalyticsLoading] = useState(false)

  useEffect(() => {
    fetchTemplates()
  }, [])

  useEffect(() => {
    if (selectedTab === "performance") {
      fetchAnalytics()
    }
  }, [selectedTab])

  async function fetchAnalytics() {
    setAnalyticsLoading(true)
    try {
      const res = await fetch("/api/outreach/templates/analytics")
      if (res.ok) {
        const data = await res.json()
        const sorted = (data.analytics || []).sort((a: TemplateAnalytics, b: TemplateAnalytics) => b.replyRate - a.replyRate)
        setAnalytics(sorted)
      }
    } catch (e) {
      console.error(e)
    } finally {
      setAnalyticsLoading(false)
    }
  }

  async function fetchTemplates() {
    try {
      const res = await fetch("/api/outreach/templates")
      if (res.ok) {
        const data = await res.json()
        setTemplates(data.templates || [])
        setLoadError(null)
      } else {
        setLoadError("Couldn't load your templates.")
      }
    } catch {
      // Never mask a failed load as "no templates found".
      setLoadError("Couldn't load your templates.")
    } finally {
      setLoading(false)
    }
  }

  async function handleCreate() {
    if (creating) return
    setCreating(true)
    try {
      const res = await fetch("/api/outreach/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        addToast({ title: "Template created", variant: "success" })
        setShowCreateDialog(false)
        setForm({ name: "", type: "INITIAL", subject: "", body: "" })
        fetchTemplates()
      } else {
        const data = await res.json()
        addToast({ title: data.error || "Failed to create", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to create", variant: "error" })
    } finally {
      setCreating(false)
    }
  }

  async function handleDelete(id: string) {
    try {
      const res = await fetch(`/api/outreach/templates/${id}`, { method: "DELETE" })
      if (res.ok) {
        addToast({ title: "Template deleted", variant: "success" })
        fetchTemplates()
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to delete", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to delete", variant: "error" })
    }
  }

  const filtered = selectedTab === "all"
    ? templates
    : templates.filter((t) => t.type === selectedTab.toUpperCase())

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Outreach</h1>
          <p className="text-gray-500">Manage your email templates and outreach</p>
        </div>
        <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              New Template
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Create Template</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="template-name">Template Name</Label>
                <Input id="template-name" placeholder="e.g., Restaurant Cold Email" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="template-type">Type</Label>
                <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v })}>
                  <SelectTrigger id="template-type" aria-label="Template type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INITIAL">Initial Cold Email</SelectItem>
                    <SelectItem value="FOLLOWUP_1">Follow-Up #1</SelectItem>
                    <SelectItem value="FOLLOWUP_2">Follow-Up #2</SelectItem>
                    <SelectItem value="MEETING">Meeting Request</SelectItem>
                    <SelectItem value="PORTFOLIO">Portfolio Introduction</SelectItem>
                    <SelectItem value="AUDIT">Website Audit Offer</SelectItem>
                    <SelectItem value="REDESIGN">Redesign Proposal</SelectItem>
                    <SelectItem value="SEO">SEO Opportunity</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="template-subject">Subject Line</Label>
                <Input id="template-subject" placeholder="Subject with {{variables}}" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="template-body">Body</Label>
                <Textarea id="template-body" placeholder="Email body with {{variables}}..." value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} rows={8} />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setShowCreateDialog(false)}>Cancel</Button>
                <Button onClick={handleCreate} disabled={creating}>
        {creating ? "Creating..." : "Create Template"}
      </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Tabs value={selectedTab} onValueChange={setSelectedTab}>
        <TabsList>
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="INITIAL">Initial</TabsTrigger>
          <TabsTrigger value="FOLLOWUP_1">Follow-Up #1</TabsTrigger>
          <TabsTrigger value="FOLLOWUP_2">Follow-Up #2</TabsTrigger>
          <TabsTrigger value="MEETING">Meeting</TabsTrigger>
          <TabsTrigger value="PORTFOLIO">Portfolio</TabsTrigger>
          <TabsTrigger value="AUDIT">Audit</TabsTrigger>
          <TabsTrigger value="REDESIGN">Redesign</TabsTrigger>
          <TabsTrigger value="SEO">SEO</TabsTrigger>
          <TabsTrigger value="performance">
            <BarChart className="mr-1 h-4 w-4" />
            Performance
          </TabsTrigger>
        </TabsList>

        <TabsContent value="performance">
          {analyticsLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Card key={i}>
                  <CardContent className="p-4">
                    <Skeleton className="h-5 w-40" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : analytics.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-12">
                <BarChart className="h-12 w-12 text-gray-300" />
                <p className="mt-2 text-lg font-medium text-gray-500">No analytics data</p>
                <p className="text-sm text-gray-400">Send some outreach to see performance</p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-0">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-gray-50">
                      <th className="px-4 py-3 text-left font-medium text-gray-600">Template</th>
                      <th className="px-4 py-3 text-left font-medium text-gray-600">Type</th>
                      <th className="px-4 py-3 text-right font-medium text-gray-600">Sent</th>
                      <th className="px-4 py-3 text-right font-medium text-gray-600">Opened</th>
                      <th className="px-4 py-3 text-right font-medium text-gray-600">Open Rate</th>
                      <th className="px-4 py-3 text-right font-medium text-gray-600">Replied</th>
                      <th className="px-4 py-3 text-right font-medium text-gray-600">Reply Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analytics.map((row) => (
                      <tr key={row.templateId} className="border-b last:border-0">
                        <td className="px-4 py-3 font-medium text-gray-900">{row.name}</td>
                        <td className="px-4 py-3">
                          <Badge className={TYPE_COLORS[row.type] || "bg-gray-100 text-gray-800"}>{row.type}</Badge>
                        </td>
                        <td className="px-4 py-3 text-right text-gray-700">{row.sent}</td>
                        <td className="px-4 py-3 text-right text-gray-700">{row.opened}</td>
                        <td className="px-4 py-3 text-right">
                          <Badge className={row.openRate > 30 ? "bg-green-100 text-green-800" : row.openRate >= 10 ? "bg-yellow-100 text-yellow-800" : "bg-red-100 text-red-800"}>
                            {row.openRate.toFixed(1)}%
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right text-gray-700">{row.replied}</td>
                        <td className="px-4 py-3 text-right">
                          <Badge className={row.replyRate > 30 ? "bg-green-100 text-green-800" : row.replyRate >= 10 ? "bg-yellow-100 text-yellow-800" : "bg-red-100 text-red-800"}>
                            {row.replyRate.toFixed(1)}%
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {selectedTab !== "performance" && (
        <>
          <div className="space-y-3">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <Card key={i}>
                  <CardContent className="p-4 space-y-3">
                    <Skeleton className="h-5 w-40" />
                    <Skeleton className="h-4 w-64" />
                  </CardContent>
                </Card>
              ))
            ) : filtered.map((template) => (
              <Card key={template.id} className="cursor-pointer transition-all hover:shadow-md">
                <CardContent className="p-4">
                  <div className="flex items-center gap-4">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50">
                      <Mail className="h-5 w-5 text-blue-600" />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-medium text-gray-900">{template.name}</h3>
                        <Badge className={TYPE_COLORS[template.type] || "bg-gray-100 text-gray-800"}>{template.type}</Badge>
                        {template.isActive && <Badge variant="outline" className="text-green-600">Active</Badge>}
                      </div>
                      <p className="text-sm text-gray-500">{template.subject}</p>
                      <p className="mt-1 text-xs text-gray-400 line-clamp-1">{template.body}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400">{new Date(template.createdAt).toLocaleDateString()}</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => setPreviewTemplate(template)}
                        aria-label={`Preview ${template.name}`}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-red-500"
                        onClick={() => handleDelete(template.id)}
                        aria-label={`Delete ${template.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {loadError ? (
            <Card className="border-red-200">
              <CardContent className="flex flex-col items-center justify-center py-12">
                <AlertTriangle className="h-10 w-10 text-red-400" />
                <p className="mt-2 text-lg font-medium text-gray-700" role="alert">
                  {loadError}
                </p>
                <p className="mt-1 text-sm text-gray-500">
                  Your templates were not loaded. Reload the page to try again.
                </p>
              </CardContent>
            </Card>
          ) : !loading && filtered.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-12">
                <Mail className="h-12 w-12 text-gray-300" />
                <p className="mt-2 text-lg font-medium text-gray-500">No templates found</p>
                <p className="text-sm text-gray-400">Create a template to start outreach</p>
              </CardContent>
            </Card>
          ) : null}
        </>
      )}

      <Dialog open={!!previewTemplate} onOpenChange={(open) => { if (!open) setPreviewTemplate(null) }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{previewTemplate?.name}</DialogTitle>
          </DialogHeader>
          {previewTemplate && (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-medium text-gray-500">Type</p>
                <Badge className={TYPE_COLORS[previewTemplate.type] || "bg-gray-100 text-gray-800"}>{previewTemplate.type}</Badge>
              </div>
              <div>
                <p className="text-xs font-medium text-gray-500">Subject</p>
                <p className="text-sm text-gray-700 mt-1">{previewTemplate.subject}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-gray-500">Body</p>
                <div className="mt-1 rounded-lg border bg-gray-50 p-4 text-sm text-gray-700 whitespace-pre-wrap">{previewTemplate.body}</div>
              </div>
              <div>
                <p className="text-xs font-medium text-gray-500">Variables</p>
                <p className="text-xs text-gray-500 mt-1">{'{{businessName}}, {{freelancerName}}, {{freelancerHeadline}}, {{recommendedService}}, {{suggestedPitch}}'}</p>
              </div>
              <div className="border-t pt-4">
                <p className="text-xs font-medium text-gray-500">Preview with sample data</p>
                <div className="mt-1 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-gray-700 whitespace-pre-wrap">
                  {previewTemplate.subject
                    .replace(/\{\{businessName\}\}/g, "Acme Corp")
                    .replace(/\{\{freelancerName\}\}/g, "John Doe")
                    .replace(/\{\{freelancerHeadline\}\}/g, "Web Developer")
                    .replace(/\{\{recommendedService\}\}/g, "Website Redesign")
                    .replace(/\{\{suggestedPitch\}\}/g, "I can help you create a modern, mobile-friendly website...")
                  }
                </div>
                <div className="mt-2 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-gray-700 whitespace-pre-wrap">
                  {previewTemplate.body
                    .replace(/\{\{businessName\}\}/g, "Acme Corp")
                    .replace(/\{\{freelancerName\}\}/g, "John Doe")
                    .replace(/\{\{freelancerHeadline\}\}/g, "Web Developer")
                    .replace(/\{\{recommendedService\}\}/g, "Website Redesign")
                    .replace(/\{\{suggestedPitch\}\}/g, "I can help you create a modern, mobile-friendly website...")
                  }
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
