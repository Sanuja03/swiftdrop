import { beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import UserManagement from '../pages/UserManagement'
import StaffSetupPage from '../pages/StaffSetupPage'
import { getAllUsers } from '../services/userManagementApi'
import { createStaffInvitation, resendStaffInvitation, acceptStaffInvitation, requestStaffInvitation, checkStaffInvitation } from '../services/staffInvitationApi'

vi.mock('../services/userManagementApi', () => ({ getAllUsers: vi.fn(), suspendUser: vi.fn(), restoreUser: vi.fn() }))
vi.mock('../services/merchantApprovalApi', () => ({ getMerchantApplications: vi.fn(async () => []), approveMerchantApplication: vi.fn(), rejectMerchantApplication: vi.fn() }))
vi.mock('../services/staffInvitationApi', () => ({ createStaffInvitation: vi.fn(), resendStaffInvitation: vi.fn(), acceptStaffInvitation: vi.fn(), requestStaffInvitation: vi.fn(), checkStaffInvitation: vi.fn() }))

const pending = { id: 'staff-one', fullName: 'Synthetic Staff', email: 'staff@example.test', phone: '0770000000', role: 'ROLE_COURIER', status: 'PENDING_APPROVAL' }
const token = 'A'.repeat(43)
beforeEach(() => {
  vi.clearAllMocks()
  window.history.replaceState(null, '', '/')
  getAllUsers.mockResolvedValue([])
  createStaffInvitation.mockResolvedValue({ user: pending, invitationEmailSent: true })
  resendStaffInvitation.mockResolvedValue({ user: pending, invitationEmailSent: true })
  acceptStaffInvitation.mockResolvedValue({})
  checkStaffInvitation.mockResolvedValue({ status: 'VALID', expiresAt: new Date(Date.now() + 86400000).toISOString() })
})

async function openForm() {
  render(<MemoryRouter><UserManagement /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Create Staff Account' }))
  return screen.getByRole('region', { name: 'Create staff account' })
}

function fill(dialog) {
  fireEvent.change(within(dialog).getByLabelText('Full name'), { target: { value: 'Synthetic Staff' } })
  fireEvent.change(within(dialog).getByLabelText('Email address'), { target: { value: 'staff@example.test' } })
  fireEvent.change(within(dialog).getByLabelText('Mobile number'), { target: { value: '0770000000' } })
}

it('admin creates a staff invitation without entering a password or choosing admin', async () => {
  const dialog = await openForm()
  expect(within(dialog).getAllByRole('option').map(option => option.textContent)).toEqual(['Courier', 'Dispatcher'])
  expect(within(dialog).queryByLabelText(/password/i)).not.toBeInTheDocument()
  fill(dialog)
  fireEvent.change(within(dialog).getByLabelText('Staff role'), { target: { value: 'ROLE_DISPATCHER' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create account and send invitation' }))
  await waitFor(() => expect(createStaffInvitation).toHaveBeenCalledWith({ fullName: 'Synthetic Staff', email: 'staff@example.test', phone: '0770000000', role: 'ROLE_DISPATCHER' }))
  expect(await screen.findByText(/Invitation sent to staff@example.test/)).toBeInTheDocument()
  expect(await screen.findByPlaceholderText('Search name, email or phone')).toHaveValue('')
})

it('shows duplicate-account errors and keeps the details available to correct', async () => {
  createStaffInvitation.mockRejectedValue(new Error('An account already uses this email address'))
  const dialog = await openForm()
  fill(dialog)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create account and send invitation' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('An account already uses this email address')
  expect(within(dialog).getByLabelText('Email address')).toHaveValue('staff@example.test')
})

it('clearly reports email failure and allows resending for the saved pending account', async () => {
  createStaffInvitation.mockResolvedValue({ user: pending, invitationEmailSent: false })
  getAllUsers.mockResolvedValueOnce([]).mockResolvedValue([pending])
  const dialog = await openForm()
  fill(dialog)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create account and send invitation' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('invitation email could not be sent')
  expect(await screen.findByText('Awaiting setup')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Resend invitation' }))
  await waitFor(() => expect(resendStaffInvitation).toHaveBeenCalledWith('staff-one'))
  expect(await screen.findByText(/Invitation sent to staff@example.test/)).toBeInTheDocument()
})

it('validates the staff mobile number before sending', async () => {
  const dialog = await openForm()
  fill(dialog)
  fireEvent.change(within(dialog).getByLabelText('Mobile number'), { target: { value: '123' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create account and send invitation' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('valid Sri Lankan mobile')
  expect(createStaffInvitation).not.toHaveBeenCalled()
})

async function setup() {
  window.history.replaceState(null, '', '/staff/setup#token=' + token)
  render(<MemoryRouter><StaffSetupPage /></MemoryRouter>)
  await waitFor(() => expect(screen.queryByText('Checking your invitation…')).not.toBeInTheDocument())
}

it('does not submit invitations just by opening the setup page and removes the fragment', async () => {
  await setup()
  expect(window.location.hash).toBe('')
  expect(acceptStaffInvitation).not.toHaveBeenCalled()
})

it('requires matching strong passwords before accepting an invitation', async () => {
  await setup()
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'Synthetic!7Pass' } })
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Different!7Pass' } })
  fireEvent.click(screen.getByRole('button', { name: 'Set password and activate account' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('passwords do not match')
  expect(acceptStaffInvitation).not.toHaveBeenCalled()
})

it('accepts the staff member’s own password and sends them to sign in', async () => {
  await setup()
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'Synthetic!7Pass' } })
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Synthetic!7Pass' } })
  fireEvent.click(screen.getByRole('button', { name: 'Set password and activate account' }))
  await waitFor(() => expect(acceptStaffInvitation).toHaveBeenCalledWith(token, 'Synthetic!7Pass'))
  expect(await screen.findByRole('heading', { name: 'Your staff account is ready' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Go to sign in' })).toHaveAttribute('href', '/login')
})

it('shows an expired-link error without claiming success', async () => {
  acceptStaffInvitation.mockRejectedValue(new Error('This invitation is invalid, expired or already used.'))
  await setup()
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'Synthetic!7Pass' } })
  fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Synthetic!7Pass' } })
  fireEvent.click(screen.getByRole('button', { name: 'Set password and activate account' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('expired or already used')
  expect(screen.queryByText('Your staff account is ready')).not.toBeInTheDocument()
})

it('explains a missing link instead of showing a password form', () => {
  render(<MemoryRouter><StaffSetupPage /></MemoryRouter>)
  expect(screen.getByRole('alert')).toHaveTextContent('missing, invalid or already used')
  expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
})

it('allows showing and hiding each password independently', async () => {
  await setup()
  const password = screen.getByLabelText('New password')
  const confirmation = screen.getByLabelText('Confirm password')
  expect(password).toHaveAttribute('type', 'password')
  fireEvent.click(screen.getByRole('button', { name: 'Show new password' }))
  expect(password).toHaveAttribute('type', 'text')
  expect(confirmation).toHaveAttribute('type', 'password')
  fireEvent.click(screen.getByRole('button', { name: 'Show confirm password' }))
  expect(confirmation).toHaveAttribute('type', 'text')
  fireEvent.click(screen.getByRole('button', { name: 'Hide new password' }))
  expect(password).toHaveAttribute('type', 'password')
  expect(acceptStaffInvitation).not.toHaveBeenCalled()
})


it('requests a replacement without exposing account eligibility', async () => {
  requestStaffInvitation.mockResolvedValue({})
  checkStaffInvitation.mockResolvedValue({ status: 'EXPIRED' })
  await setup()
  expect(screen.getByRole('alert')).toHaveTextContent('link has expired')
  expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Request a new invitation' }))
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'staff@example.test' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
  await waitFor(() => expect(requestStaffInvitation).toHaveBeenCalledWith('staff@example.test'))
  expect(await screen.findByRole('status')).toHaveTextContent('If your account is eligible')
  expect(screen.queryByRole('button', { name: 'Send request' })).not.toBeInTheDocument()
})

it('hides replacement requests while the invitation is valid', async () => {
  await setup()
  expect(screen.getByLabelText('New password')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Request a new invitation' })).not.toBeInTheDocument()
})
it('does not offer replacement for used or invalid invitations', async () => {
  checkStaffInvitation.mockResolvedValue({ status: 'INVALID' })
  await setup()
  expect(screen.getByRole('alert')).toHaveTextContent('already used')
  expect(screen.queryByRole('button', { name: 'Request a new invitation' })).not.toBeInTheDocument()
})
