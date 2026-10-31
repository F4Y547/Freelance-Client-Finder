"use client"

import { useEffect } from "react"
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet"
import L from "leaflet"
import "leaflet/dist/leaflet.css"

interface Business {
  id: string
  name: string
  latitude: number | null
  longitude: number | null
  opportunity: { score: number }
}

declare global {
  interface Window {
    __leafletMarkerClick?: (id: string) => void
  }
}

function createIcon(score: number) {
  const color =
    score >= 80 ? "#ef4444" : score >= 60 ? "#f97316" : "#3b82f6"
  return L.divIcon({
    className: "",
    html: `<div style="width:24px;height:24px;border-radius:50%;background:${color};border:2px solid white;box-shadow:0 1px 3px rgba(0,0,0,0.3);"></div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  })
}

function MapUpdater({
  businesses,
  onMarkerClick,
}: {
  businesses: Business[]
  onMarkerClick: (id: string) => void
}) {
  const map = useMap()

  useEffect(() => {
    if (businesses.length > 0) {
      const valid = businesses.filter(
        (b) => b.latitude != null && b.longitude != null
      )
      if (valid.length > 0) {
        const bounds = L.latLngBounds(
          valid.map((b) => [b.latitude!, b.longitude!] as [number, number])
        )
        map.fitBounds(bounds, { padding: [40, 40] })
      }
    }
  }, [businesses, map])

  useEffect(() => {
    window.__leafletMarkerClick = onMarkerClick
  }, [onMarkerClick])

  return null
}

export default function BusinessMap({
  businesses,
  onMarkerClick,
}: {
  businesses: Business[]
  onMarkerClick: (id: string) => void
}) {
  const handleMarkerClick = (id: string) => {
    onMarkerClick(id)
  }

  return (
    <div className="h-full w-full">
      <MapContainer
        center={[23.8103, 90.4125]}
        zoom={12}
        style={{ height: "100%", width: "100%" }}
        scrollWheelZoom={true}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapUpdater businesses={businesses} onMarkerClick={handleMarkerClick} />
        {businesses.map((b) =>
          b.latitude != null && b.longitude != null ? (
            <Marker
              key={b.id}
              position={[b.latitude, b.longitude]}
              icon={createIcon(b.opportunity.score)}
              eventHandlers={{
                click: () => handleMarkerClick(b.id),
              }}
            >
              <Popup>
                <div className="text-sm">
                  <p className="font-semibold">{b.name}</p>
                  <p className="text-gray-500">
                    Score: {b.opportunity.score}
                  </p>
                </div>
              </Popup>
            </Marker>
          ) : null
        )}
      </MapContainer>
    </div>
  )
}
