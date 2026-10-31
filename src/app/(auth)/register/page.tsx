import type { Metadata } from "next"
import Image from "next/image"
import RegisterForm from "./register-form"

export const metadata: Metadata = {
  title: "Create account — ClientFinder",
}

export default function RegisterPage() {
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
        <h1 className="text-3xl font-extrabold tracking-tight text-gray-900">
          Create your account
        </h1>
        <p className="mt-2 text-sm text-gray-600">
          Free plan, no card needed — run your first search in minutes
        </p>
      </div>
      <RegisterForm />
    </div>
  )
}
