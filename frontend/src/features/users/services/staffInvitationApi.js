import { request } from '@/shared/api/httpClient'

export function createStaffInvitation(details) {
  return request('/admin/staff-invitations', { method: 'POST', json: details })
}

export function resendStaffInvitation(userId) {
  return request(`/admin/staff-invitations/${encodeURIComponent(userId)}/resend`, { method: 'POST' })
}

export function acceptStaffInvitation(token, password) {
  return request('/auth/staff-invitations/accept', {
    method: 'POST', json: { token, password }, redirectOnUnauthorized: false,
  })
}

export function requestStaffInvitation(email) {
  return request('/auth/staff-invitations/request', {
    method: 'POST', json: { email }, redirectOnUnauthorized: false,
  })
}

export function checkStaffInvitation(token) {
  return request('/auth/staff-invitations/check', {
    method: 'POST', json: { token }, redirectOnUnauthorized: false,
  })
}
