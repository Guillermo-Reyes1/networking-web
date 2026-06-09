/**
 * @jest-environment jsdom
 */
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom'
import { LoginForm } from './LoginForm'

jest.mock('next-auth/react', () => ({
  signIn: jest.fn(),
}))

jest.mock('next/navigation', () => ({
  useSearchParams: jest.fn(),
}))

jest.mock('next/link', () => {
  const MockLink = ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  )
  MockLink.displayName = 'MockLink'
  return MockLink
})

import { signIn } from 'next-auth/react'
import { useSearchParams } from 'next/navigation'

const mockSignIn = signIn as jest.Mock
const mockUseSearchParams = useSearchParams as jest.Mock

beforeEach(() => {
  jest.clearAllMocks()
})

describe('LoginForm', () => {
  it('renders with ?error=CredentialsSignin — shows error message', () => {
    mockUseSearchParams.mockReturnValue({ get: (key: string) => key === 'error' ? 'CredentialsSignin' : null })

    render(<LoginForm />)
    expect(screen.getByText(/email or password is incorrect/i)).toBeInTheDocument()
  })

  it('renders with no error param — error message absent', () => {
    mockUseSearchParams.mockReturnValue({ get: () => null })

    render(<LoginForm />)
    expect(screen.queryByText(/email or password is incorrect/i)).not.toBeInTheDocument()
  })

  it('form submit — calls signIn with correct args', async () => {
    mockUseSearchParams.mockReturnValue({ get: () => null })
    mockSignIn.mockResolvedValue(undefined)

    render(<LoginForm />)
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'user@example.com' } })
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'password123' } })
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }))

    await waitFor(() => {
      expect(mockSignIn).toHaveBeenCalledWith('credentials', {
        email: 'user@example.com',
        password: 'password123',
        callbackUrl: '/dashboard',
      })
    })
  })
})
