import type { Metadata } from "next"
import { Inter } from "next/font/google"
import "./globals.css"
import { ToastProvider } from "@/components/ui/toast"

const inter = Inter({ subsets: ["latin"] })

export const metadata: Metadata = {
  metadataBase: new URL('https://clientfinder.online'),
  title: "ClientFinder - Find Your Next Clients",
  description: "AI-powered client discovery and outreach platform for freelancers",
  // Favicons are provided by src/app/favicon.ico, icon.png, and apple-icon.png.
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  )
}
