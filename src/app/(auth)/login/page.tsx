import type { Metadata } from "next"
import Image from "next/image"
import LoginForm from "./login-form"

export const metadata: Metadata = {
  title: "Sign in — ClientFinder",
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: Promise<{ registered?: string }>
}) {
  const params = (await searchParams) ?? {}
  return (
    <div className="w-full max-w-md">
      <div className="mb-8 flex flex-col items-center text-center">
        <Image
          src="/clientfinder.png"
          alt=""
          width={48}
          height={48}
          className="mb-4 h-12 w-12 rounded-xl md:hidden"
        />
        <h1 className="text-3xl font-extrabold tracking-tight text-gray-900">Welcome back</h1>
        <p className="mt-2 text-sm text-gray-600">Sign in to your ClientFinder account</p>
      </div>
      <LoginForm registered={params.registered === "1"} />
    </div>
  )
}
