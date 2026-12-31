import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { serverComponentAuthOptions } from '@/lib/auth'
import { LogoutButton } from './LogoutButton'

export default async function DashboardPage() {
  const session = await getServerSession(serverComponentAuthOptions)
  if (!session) redirect('/login')
  if (session.error === 'RefreshTokenExpired') redirect('/login')

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <p className="text-sm text-gray-600">Signed in as {session.user.email}</p>
      <LogoutButton />
    </main>
  )
}
