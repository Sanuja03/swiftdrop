import { useState } from 'react'
import { createStaffInvitation } from '../services/staffInvitationApi'

export default function CreateStaffForm({ onCreated, onCancel, onBusyChange }) {
  const [details, setDetails] = useState({ fullName: '', email: '', phone: '', role: 'ROLE_COURIER' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function update(event) {
    setDetails(current => ({ ...current, [event.target.name]: event.target.value }))
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    if (!details.fullName.trim()) { setError('Enter the staff member’s name.'); return }
    if (!/^\s*(?:\+94[\s-]?|0)7[01245678](?:[\s-]?\d){7}\s*$/.test(details.phone)) {
      setError('Enter a valid Sri Lankan mobile number.'); return
    }
    setBusy(true)
    onBusyChange(true)
    try {
      const response = await createStaffInvitation({ ...details,
        fullName: details.fullName.trim(), email: details.email.trim(), phone: details.phone.trim() })
      await onCreated(response)
    } catch (failure) {
      setError(failure.message || 'Unable to create the staff account.')
    } finally {
      setBusy(false)
      onBusyChange(false)
    }
  }

  return <form onSubmit={submit}>
    <p>The staff member will receive a setup link and choose their own password. The link expires after 24 hours.</p>
    <fieldset className="um-staff-fields" disabled={busy}>
      <label className="um-field">Full name
        <input name="fullName" autoComplete="name" required maxLength={150} value={details.fullName} onChange={update} />
      </label>
      <label className="um-field">Email address
        <input name="email" type="email" autoComplete="email" required maxLength={255} value={details.email} onChange={update} />
      </label>
      <label className="um-field">Mobile number
        <input name="phone" type="tel" autoComplete="tel" required maxLength={30} placeholder="077 123 4567" value={details.phone} onChange={update} />
      </label>
      <label className="um-field">Staff role
        <select name="role" value={details.role} onChange={update}>
          <option value="ROLE_COURIER">Courier</option>
          <option value="ROLE_DISPATCHER">Dispatcher</option>
        </select>
      </label>
    </fieldset>
    {error && <p className="um-error" role="alert">{error}</p>}
    <div className="um-modal-footer">
      <button type="button" className="um-button um-button--outline" disabled={busy} onClick={onCancel}>Cancel</button>
      <button type="submit" className="um-button um-button--primary" disabled={busy}>
        {busy ? 'Creating account…' : 'Create account and send invitation'}
      </button>
    </div>
  </form>
}
