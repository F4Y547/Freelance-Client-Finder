import { NextResponse } from "next/server"
import { oauthConfigured } from "@/lib/oauth"

export async function GET() {
  return NextResponse.json({
    gmail: oauthConfigured("GMAIL"),
    outlook: oauthConfigured("OUTLOOK"),
  })
}
