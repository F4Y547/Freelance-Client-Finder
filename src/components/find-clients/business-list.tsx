import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Search,
  MapPin,
  Globe,
  Phone,
  Mail,
  Star,
  ChevronRight,
  BookmarkPlus,
  AlertTriangle,
} from "lucide-react"

export interface Business {
  id: string
  name: string
  category: { name: string } | null
  address: string | null
  city: string | null
  phone: string | null
  website: string | null
  email: string | null
  rating: number | null
  reviewCount: number | null
  latitude: number | null
  longitude: number | null
  opportunity: {
    score: number
    priority: string
    recommendedService: string | null
    evidence: string[]
  }
}

export function BusinessList({
  loading,
  loadError,
  businesses,
  onOpen,
  onSave,
}: {
  loading: boolean
  loadError: string | null
  businesses: Business[]
  onOpen: (businessId: string) => void
  onSave: (businessId: string) => void
}) {
  return (
    <div className="flex-1 space-y-3 overflow-y-auto">
      {loading ? (
        Array.from({ length: 5 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="p-4">
              <div className="flex items-start justify-between">
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-64" />
                </div>
                <Skeleton className="h-12 w-12 rounded-lg" />
              </div>
            </CardContent>
          </Card>
        ))
      ) : loadError ? (
        <Card className="border-red-200">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <AlertTriangle className="h-10 w-10 text-red-400" />
            <p className="mt-2 text-lg font-medium text-gray-700" role="alert">
              {loadError}
            </p>
            <p className="mt-1 text-sm text-gray-500">
              The results below are unavailable, not empty. Try your search again.
            </p>
          </CardContent>
        </Card>
      ) : businesses.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Search className="h-12 w-12 text-gray-300" />
            <p className="mt-2 text-lg font-medium text-gray-500">No businesses found</p>
            <p className="text-sm text-gray-400">Try adjusting your search criteria</p>
          </CardContent>
        </Card>
      ) : (
        businesses.map((business) => (
          <Card
            id={`business-${business.id}`}
            key={business.id}
            className="cursor-pointer transition-all hover:shadow-md"
            onClick={() => onOpen(business.id)}
          >
            <CardContent className="p-4">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-gray-900">{business.name}</h3>
                    {business.category && <Badge variant="secondary">{business.category.name}</Badge>}
                  </div>
                  <div className="mt-1 flex items-center gap-3 text-sm text-gray-500">
                    {business.city && (
                      <span className="flex items-center gap-1">
                        <MapPin className="h-3 w-3" />
                        {business.city}
                      </span>
                    )}
                    {business.address && <span>{business.address}</span>}
                  </div>
                  {business.opportunity.recommendedService && (
                    <p className="mt-2 text-sm text-blue-600">{business.opportunity.recommendedService}</p>
                  )}
                  <div className="mt-2 flex items-center gap-2">
                    {business.website && (
                      <Badge variant="outline" className="text-xs">
                        <Globe className="mr-1 h-3 w-3" />
                        Website
                      </Badge>
                    )}
                    {business.email && (
                      <Badge variant="outline" className="text-xs">
                        <Mail className="mr-1 h-3 w-3" />
                        Email
                      </Badge>
                    )}
                    {business.phone && (
                      <Badge variant="outline" className="text-xs">
                        <Phone className="mr-1 h-3 w-3" />
                        Phone
                      </Badge>
                    )}
                    {business.rating && (
                      <Badge variant="outline" className="text-xs">
                        <Star className="mr-1 h-3 w-3" />
                        {business.rating}
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-lg font-bold text-lg ${
                      business.opportunity.score >= 90 ? "bg-red-100 text-red-700" :
                      business.opportunity.score >= 80 ? "bg-orange-100 text-orange-700" :
                      business.opportunity.score >= 65 ? "bg-yellow-100 text-yellow-700" :
                      "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {business.opportunity.score}
                  </div>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={(e) => { e.stopPropagation(); onSave(business.id) }}
                      aria-label={`Save ${business.name} as a lead`}
                    >
                      <BookmarkPlus className="h-4 w-4" />
                    </Button>
                    <span aria-hidden="true">
                      <ChevronRight className="h-4 w-4" />
                    </span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        ))
      )}
    </div>
  )
}
