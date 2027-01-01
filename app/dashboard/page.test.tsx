/**
 * @jest-environment jsdom
 */
import '@testing-library/jest-dom'
import { render, screen } from '@testing-library/react'
import DashboardPage from './page'

jest.mock('next-auth', () => ({ getServerSession: jest.fn() }))
jest.mock('@/lib/auth', () => ({ serverComponentAuthOptions: {} }))
jest.mock('@/lib/api', () => ({ callApi: jest.fn() }))
jest.mock('./LogoutButton', () => ({ LogoutButton: () => null }))

import { getServerSession } from 'next-auth'
import { callApi } from '@/lib/api'

const mockSession = getServerSession as jest.Mock
const mockCall = callApi as jest.Mock
const open = (page?: string | string[]) => DashboardPage({ searchParams: Promise.resolve({ page }) })
const redirectTo = (path: string) => expect.objectContaining({ digest: expect.stringContaining(`;${path};`) })
const list = (data: unknown[], total_pages: number) =>
  mockCall.mockResolvedValue({ status: 'ok', data: { data, pagination: { page: 1, total: data.length, total_pages } } })

beforeEach(() => {
  jest.resetAllMocks()
  mockSession.mockResolvedValue({ user: { email: 'a@example.com' } })
})

it.each([null, { error: 'RefreshTokenExpired' }])('session %j — redirects to login', async (session) => {
  mockSession.mockResolvedValue(session)
  await expect(open()).rejects.toEqual(redirectTo('/login'))
  expect(mockCall).not.toHaveBeenCalled()
})

it('shows the stored follow-up day, and links to the contact', async () => {
  list([{ id: 'c1', name: 'Jane', role: 'CTO', company: 'Acme', follow_up_date: '2026-03-01', priority: 'hot' }], 1)
  render(await open())
  expect(screen.getByText('Follow up Mar 1, 2026')).toBeInTheDocument()
  expect(screen.getByText('CTO · Acme')).toBeInTheDocument()
  expect(screen.getByText('Hot')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Jane' })).toHaveAttribute('href', '/dashboard/contacts/c1')
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
})

it('empty list — says so', async () => {
  list([], 0)
  render(await open('5'))
  expect(screen.getByText(/No contacts yet/)).toBeInTheDocument()
})

it.each([undefined, 'x', '0', '-1', ['2', '3'], '9'.repeat(30)])('page %j — opens page 1', async (page) => {
  list([], 0)
  await open(page)
  expect(mockCall).toHaveBeenCalledWith('GET', '/api/contacts?page=1')
})

it('page past the end — redirects to the last page', async () => {
  list([], 3)
  await expect(open('9')).rejects.toEqual(redirectTo('/dashboard?page=3'))
})
