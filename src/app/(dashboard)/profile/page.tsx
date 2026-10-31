"use client"
import { useEffect, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { useToast } from "@/components/ui/toast"
import {
  User,
  Briefcase,
  Globe,
  DollarSign,
  Target,
  Save,
  Plus,
  X,
  AlertTriangle,
} from "lucide-react"

const SKILL_SUGGESTIONS = [
  "WordPress", "React", "Next.js", "Node.js", "PHP", "Laravel",
  "UI Design", "UX Design", "Figma", "Adobe XD",
  "SEO", "Google Ads", "Facebook Ads", "Social Media Marketing",
  "Photography", "Video Editing", "Motion Graphics",
  "Copywriting", "Content Writing", "Email Marketing",
]

export default function ProfilePage() {
  const { addToast } = useToast()
  const [loading, setLoading] = useState(true)
  const [completeness, setCompleteness] = useState(0)
  const [profile, setProfile] = useState({
    displayName: "",
    bio: "",
    headline: "",
    country: "",
    timezone: "",
    primaryProfession: "",
    yearsOfExperience: 0,
    hourlyRate: 0,
    currency: "USD",
    minProjectValue: 0,
    preferredProjectValue: 0,
    preferredCompanySize: "",
    preferredIndustries: [] as string[],
  })
  const [selectedSkills, setSelectedSkills] = useState<string[]>([])
  const [skillInput, setSkillInput] = useState("")
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    async function fetchProfile() {
      try {
        const res = await fetch("/api/profile")
        if (!res.ok) {
          setLoadError(
            res.status === 401
              ? "Your session has expired. Please sign in again."
              : "Couldn't load your profile."
          )
          return
        }
        const data = await res.json()
        setLoadError(null)
        if (data.profile) {
            setProfile({
              displayName: data.profile.displayName || "",
              bio: data.profile.bio || "",
              headline: data.profile.headline || "",
              country: data.profile.country || "",
              timezone: data.profile.timezone || "",
              primaryProfession: data.profile.primaryProfession || "",
              yearsOfExperience: Number(data.profile.yearsOfExperience) || 0,
              hourlyRate: Number(data.profile.hourlyRate) || 0,
              currency: data.profile.currency || "USD",
              minProjectValue: Number(data.profile.minProjectValue) || 0,
              preferredProjectValue: Number(data.profile.preferredProjectValue) || 0,
              preferredCompanySize: data.profile.preferredCompanySize || "",
              preferredIndustries: Array.isArray(data.profile.preferredIndustries)
                ? data.profile.preferredIndustries
                : [],
            })
          }
          if (data.profile?.skills) {
            setSelectedSkills(data.profile.skills.map((s: { skill: { name: string } }) => s.skill.name))
          }
      } catch {
        setLoadError("Couldn't load your profile. Check your connection and try again.")
      } finally {
        setLoading(false)
      }
    }
    async function fetchCompleteness() {
      try {
        const res = await fetch("/api/profile/completeness")
        if (res.ok) {
          const data = await res.json()
          setCompleteness(data.completeness ?? 0)
        }
      } catch (e) {
        console.error(e)
      }
    }
    fetchProfile()
    fetchCompleteness()
  }, [])

  const handleSave = async () => {
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...profile,
          preferredCompanySize: profile.preferredCompanySize || null,
          skills: selectedSkills,
        }),
      })
      if (res.ok) {
        addToast({ title: "Profile saved", variant: "success" })
        const compRes = await fetch("/api/profile/completeness")
        if (compRes.ok) {
          const compData = await compRes.json()
          setCompleteness(compData.completeness ?? 0)
        }
      } else {
        const data = await res.json().catch(() => null)
        addToast({ title: data?.error || "Failed to save", variant: "error" })
      }
    } catch {
      addToast({ title: "Failed to save", variant: "error" })
    }
  }

  const addSkill = (skill: string) => {
    if (skill && !selectedSkills.includes(skill)) {
      setSelectedSkills([...selectedSkills, skill])
      setSkillInput("")
    }
  }

  const removeSkill = (skill: string) => {
    setSelectedSkills(selectedSkills.filter((s) => s !== skill))
  }

  const toggleIndustry = (cat: string) => {
    const selected = profile.preferredIndustries.includes(cat)
    setProfile({
      ...profile,
      preferredIndustries: selected
        ? profile.preferredIndustries.filter((c) => c !== cat)
        : [...profile.preferredIndustries, cat],
    })
  }

  const filteredSuggestions = SKILL_SUGGESTIONS.filter(
    (s) => s.toLowerCase().includes(skillInput.toLowerCase()) && !selectedSkills.includes(s)
  )

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="h-8 w-32 rounded bg-gray-200" />
            <div className="mt-2 h-4 w-48 rounded bg-gray-200" />
          </div>
        </div>
        <div className="h-10 w-full rounded bg-gray-200" />
        <Card>
          <CardContent className="p-6 space-y-4">
            <div className="h-20 w-20 rounded-full bg-gray-200" />
            <div className="h-10 w-full rounded bg-gray-200" />
            <div className="h-10 w-full rounded bg-gray-200" />
          </CardContent>
        </Card>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Profile</h1>
          <p className="text-gray-500">Manage your freelancer profile</p>
        </div>
        <Card className="border-red-200">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <AlertTriangle className="h-10 w-10 text-red-400" />
            <p className="mt-2 text-lg font-medium text-gray-700" role="alert">
              {loadError}
            </p>
            <p className="mt-1 text-sm text-gray-500">
              Your profile was not loaded, so it cannot be edited safely. Reload the page to try again.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Profile</h1>
          <p className="text-gray-500">Manage your freelancer profile</p>
        </div>
        <Button onClick={handleSave}>
          <Save className="mr-2 h-4 w-4" />
          Save Profile
        </Button>
      </div>

      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-gray-700">Profile Completeness</span>
            <span className="text-sm font-bold text-gray-900">{completeness}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-gray-100">
            <div className="h-2 rounded-full bg-blue-500 transition-all" style={{ width: `${completeness}%` }} />
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="personal">
        <TabsList>
          <TabsTrigger value="personal">
            <User className="mr-2 h-4 w-4" />
            Personal
          </TabsTrigger>
          <TabsTrigger value="professional">
            <Briefcase className="mr-2 h-4 w-4" />
            Professional
          </TabsTrigger>
          <TabsTrigger value="skills">
            <Target className="mr-2 h-4 w-4" />
            Skills & Services
          </TabsTrigger>
          <TabsTrigger value="targeting">
            <Globe className="mr-2 h-4 w-4" />
            Targeting
          </TabsTrigger>
          <TabsTrigger value="commercial">
            <DollarSign className="mr-2 h-4 w-4" />
            Commercial
          </TabsTrigger>
        </TabsList>

        <TabsContent value="personal" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Personal Information</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-4">
                <Avatar className="h-20 w-20">
                  <AvatarFallback className="bg-blue-100 text-blue-700 text-xl">
                    {profile.displayName ? profile.displayName[0] : "U"}
                  </AvatarFallback>
                </Avatar>
                <Button variant="outline" size="sm">Change Photo</Button>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="profile-display-name">Display Name</Label>
                  <Input id="profile-display-name" value={profile.displayName} onChange={(e) => setProfile({ ...profile, displayName: e.target.value })} placeholder="Your name" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-headline">Headline</Label>
                  <Input id="profile-headline" value={profile.headline} onChange={(e) => setProfile({ ...profile, headline: e.target.value })} placeholder="e.g., Full-Stack Developer" />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="profile-bio">Bio</Label>
                <Textarea id="profile-bio" value={profile.bio} onChange={(e) => setProfile({ ...profile, bio: e.target.value })} placeholder="Tell businesses about yourself..." rows={4} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="profile-country">Country</Label>
                  <Select value={profile.country} onValueChange={(v) => setProfile({ ...profile, country: v })}>
                    <SelectTrigger id="profile-country" aria-label="Country"><SelectValue placeholder="Select" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Bangladesh">Bangladesh</SelectItem>
                      <SelectItem value="India">India</SelectItem>
                      <SelectItem value="USA">USA</SelectItem>
                      <SelectItem value="UK">UK</SelectItem>
                      <SelectItem value="Canada">Canada</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-timezone">Timezone</Label>
                  <Select value={profile.timezone} onValueChange={(v) => setProfile({ ...profile, timezone: v })}>
                    <SelectTrigger id="profile-timezone" aria-label="Timezone"><SelectValue placeholder="Select" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Asia/Dhaka">Asia/Dhaka</SelectItem>
                      <SelectItem value="Asia/Kolkata">Asia/Kolkata</SelectItem>
                      <SelectItem value="America/New_York">America/New_York</SelectItem>
                      <SelectItem value="Europe/London">Europe/London</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="professional" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Professional Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="profile-profession">Primary Profession</Label>
                  <Select value={profile.primaryProfession} onValueChange={(v) => setProfile({ ...profile, primaryProfession: v })}>
                    <SelectTrigger id="profile-profession" aria-label="Primary Profession"><SelectValue placeholder="Select" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Web Developer">Web Developer</SelectItem>
                      <SelectItem value="UI/UX Designer">UI/UX Designer</SelectItem>
                      <SelectItem value="Graphic Designer">Graphic Designer</SelectItem>
                      <SelectItem value="SEO Specialist">SEO Specialist</SelectItem>
                      <SelectItem value="Digital Marketer">Digital Marketer</SelectItem>
                      <SelectItem value="Photographer">Photographer</SelectItem>
                      <SelectItem value="Video Editor">Video Editor</SelectItem>
                      <SelectItem value="Copywriter">Copywriter</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-years">Years of Experience</Label>
                  <Input id="profile-years" type="number" value={profile.yearsOfExperience} onChange={(e) => setProfile({ ...profile, yearsOfExperience: parseInt(e.target.value) || 0 })} min={0} max={50} />
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="skills" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Skills</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                    {selectedSkills.map((skill) => (
                  <Badge key={skill} variant="secondary" className="gap-1">
                    {skill}
                    <button
                      type="button"
                      aria-label={`Remove ${skill}`}
                      onClick={() => removeSkill(skill)}
                      className="ml-1 hover:text-red-500"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
              <div className="relative">
                <Input
                  placeholder="Type to add skills..."
                  value={skillInput}
                  onChange={(e) => setSkillInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault()
                      addSkill(skillInput)
                    }
                  }}
                />
                {skillInput && filteredSuggestions.length > 0 && (
                  <div className="absolute z-10 mt-1 w-full rounded-lg border border-gray-200 bg-white shadow-lg">
                    {filteredSuggestions.slice(0, 5).map((suggestion) => (
                      <button
                        key={suggestion}
                        className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50"
                        onClick={() => addSkill(suggestion)}
                      >
                        <Plus className="h-3 w-3" />
                        {suggestion}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="targeting" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Target Preferences</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label id="profile-categories-label">Preferred Business Categories</Label>
                <div className="flex flex-wrap gap-2" role="group" aria-labelledby="profile-categories-label">
                  {["Restaurant", "Hotel", "Healthcare", "Fitness", "Retail", "Technology"].map((cat) => {
                    const selected = profile.preferredIndustries.includes(cat)
                    return (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleIndustry(cat)}
                        className="focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-full"
                      >
                        <Badge
                          variant={selected ? "secondary" : "outline"}
                          className="cursor-pointer hover:bg-blue-50 hover:text-blue-700"
                        >
                          {cat}
                        </Badge>
                      </button>
                    )
                  })}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="profile-company-size">Preferred Company Size</Label>
                <Select
                  value={profile.preferredCompanySize || "any"}
                  onValueChange={(v) =>
                    setProfile({ ...profile, preferredCompanySize: v === "any" ? "" : v })
                  }
                >
                  <SelectTrigger id="profile-company-size" aria-label="Preferred Company Size"><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">Any size</SelectItem>
                    <SelectItem value="solo">Solo (1 person)</SelectItem>
                    <SelectItem value="small">Small (2-10)</SelectItem>
                    <SelectItem value="medium">Medium (11-50)</SelectItem>
                    <SelectItem value="large">Large (51+)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="commercial" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Commercial Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="profile-hourly-rate">Hourly Rate</Label>
                  <Input id="profile-hourly-rate" type="number" value={profile.hourlyRate} onChange={(e) => setProfile({ ...profile, hourlyRate: parseFloat(e.target.value) || 0 })} min={0} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-currency">Currency</Label>
                  <Select value={profile.currency} onValueChange={(v) => setProfile({ ...profile, currency: v })}>
                    <SelectTrigger id="profile-currency" aria-label="Currency"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="USD">USD</SelectItem>
                      <SelectItem value="EUR">EUR</SelectItem>
                      <SelectItem value="GBP">GBP</SelectItem>
                      <SelectItem value="BDT">BDT</SelectItem>
                      <SelectItem value="INR">INR</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-min-project">Min Project Value</Label>
                  <Input id="profile-min-project" type="number" value={profile.minProjectValue} onChange={(e) => setProfile({ ...profile, minProjectValue: parseFloat(e.target.value) || 0 })} min={0} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="profile-preferred-value">Preferred Project Value</Label>
                  <Input id="profile-preferred-value" type="number" value={profile.preferredProjectValue} onChange={(e) => setProfile({ ...profile, preferredProjectValue: parseFloat(e.target.value) || 0 })} min={0} />
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
