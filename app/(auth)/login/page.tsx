import { Suspense } from 'react'
import { LoginForm } from './LoginForm'

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      {/* Suspense required: LoginForm uses useSearchParams() */}
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </main>
  )
}
