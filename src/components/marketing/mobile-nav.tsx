"use client"

import { Menu } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { APP_ORIGIN } from "@/lib/site"
import { cn } from "@/lib/utils"

const LINKS = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#pricing", label: "Pricing" },
  { href: "#faq", label: "FAQ" },
]

export function MobileNav() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Open navigation menu"
          className="text-gray-700 md:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent
        className="left-0 top-0 w-full max-w-none translate-x-0 translate-y-0 rounded-b-2xl border-b border-gray-200 p-6 data-[state=closed]:animate-none data-[state=open]:animate-none"
      >
        <DialogTitle className="sr-only">Navigation</DialogTitle>
        <nav aria-label="Mobile" className="flex flex-col gap-1">
          {LINKS.map((link) => (
            <DialogClose asChild key={link.href}>
              <a
                href={link.href}
                className="rounded-lg px-3 py-2.5 text-base font-medium text-gray-800 hover:bg-gray-50 focus-visible:bg-gray-50"
              >
                {link.label}
              </a>
            </DialogClose>
          ))}
        </nav>
        <div className="mt-4 flex flex-col gap-2 border-t border-gray-200 pt-4">
          <a
            href={`${APP_ORIGIN}/login`}
            className={cn(buttonVariants({ variant: "outline" }), "w-full")}
          >
            Sign in
          </a>
          <a href={`${APP_ORIGIN}/register`} className={cn(buttonVariants(), "w-full")}>
            Get started free
          </a>
        </div>
      </DialogContent>
    </Dialog>
  )
}
