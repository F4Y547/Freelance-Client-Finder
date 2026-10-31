import { ImageResponse } from "next/og"

export const alt = "ClientFinder — find your next clients before your competitors do"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: "linear-gradient(135deg, #1d4ed8 0%, #1e40af 55%, #172554 100%)",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 16,
              background: "#ffffff",
              color: "#1d4ed8",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 36,
              fontWeight: 800,
            }}
          >
            CF
          </div>
          <div style={{ fontSize: 36, fontWeight: 700, letterSpacing: -1 }}>
            ClientFinder
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>
            Find your next clients
          </div>
          <div style={{ fontSize: 34, color: "#bfdbfe", lineHeight: 1.3, maxWidth: 940 }}>
            Turn Google Maps searches into scored leads, send outreach from your own
            email account, and close deals from one pipeline.
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 26, color: "#93c5fd" }}>
          <div
            style={{
              padding: "8px 20px",
              borderRadius: 999,
              background: "rgba(255,255,255,0.14)",
              display: "flex",
            }}
          >
            clientfinder.online
          </div>
          <div style={{ display: "flex" }}>Built for freelancers &amp; small agencies</div>
        </div>
      </div>
    ),
    { ...size }
  )
}
