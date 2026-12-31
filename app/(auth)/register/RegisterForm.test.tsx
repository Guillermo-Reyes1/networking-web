/**
 * @jest-environment jsdom
 */
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom'
import { RegisterForm } from './RegisterForm'

jest.mock('next-auth/react', () => ({
  signIn: jest.fn(),
}))

jest.mock('next/link', () => {
  const MockLink = ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  )
  MockLink.displayName = 'MockLink'
  return MockLink
})

import { signIn } from 'next-auth/react'
const mockSignIn = signIn as jest.Mock

const globalFetch = global.fetch

beforeEach(() => {
  jest.clearAllMocks()
  global.fetch = jest.fn()
})

afterEach(() => {
  global.fetch = globalFetch
})

describe('RegisterForm', () => {
  it('duplicate email — shows "account already exists" error', async () => {
    ;(global.fetch as jest.Mock).mockResolvedValue({
      status: 409,
      json: async () => ({ error: 'EMAIL_ALREADY_EXISTS' }),
    })

    render(<RegisterForm />)
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'dupe@example.com' } })
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'password123' } })
    fireEvent.submit(screen.getByRole('button', { name: /create account/i }))

    await waitFor(() => {
      expect(screen.getByText(/an account with this email address already exists/i)).toBeInTheDocument()
    })
    expect(mockSignIn).not.toHaveBeenCalled()
  })

  it.each([
    ['succeeds', () => Promise.resolve({ status: 204 })],
    ['fails', () => Promise.reject(new Error('down'))],
  ])('201 response — revokes the unused token pair, then signs in (revocation %s)', async (_name, revoke) => {
    ;(global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        status: 201,
        json: async () => ({ access_token: 'access-1', refresh_token: 'refresh-1' }),
      })
      .mockImplementationOnce(revoke)
    mockSignIn.mockResolvedValue(undefined)

    render(<RegisterForm />)
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'new@example.com' } })
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'password123' } })
    fireEvent.submit(screen.getByRole('button', { name: /create account/i }))

    await waitFor(() => {
      expect(mockSignIn).toHaveBeenCalledWith('credentials', {
        email: 'new@example.com',
        password: 'password123',
        callbackUrl: '/dashboard',
      })
    })
    expect(global.fetch).toHaveBeenLastCalledWith('/api/auth/logout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sync-Version': '1',
        Authorization: 'Bearer access-1',
      },
      body: JSON.stringify({ refresh_token: 'refresh-1' }),
    })
  })

  it('password < 8 chars — shows field error without calling fetch', async () => {
    render(<RegisterForm />)
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'new@example.com' } })
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'short' } })
    fireEvent.submit(screen.getByRole('button', { name: /create account/i }))

    await waitFor(() => {
      expect(screen.getByText(/password must be at least 8 characters/i)).toBeInTheDocument()
    })
    expect(global.fetch).not.toHaveBeenCalled()
  })
})
