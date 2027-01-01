'use client'
// "use client" — Next.js requires error boundaries to be client components

export default function DashboardError() {
  return (
    <main className="mx-auto max-w-xl space-y-4 p-4 sm:p-8">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="text-sm">Your contacts could not be loaded. Please try again.</p>
      <button
        onClick={() => window.location.reload()}
        className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
      >
        Try again
      </button>
    </main>
  )
}
