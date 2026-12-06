import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Logo from '@/shared/components/brand/Logo'
import Button from '@/shared/components/ui/Button'
import { acceptStaffInvitation, requestStaffInvitation, checkStaffInvitation } from '../services/staffInvitationApi'
import styles from './StaffSetupPage.module.css'
export default function StaffSetupPage() {
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') || '')
  const [linkStatus, setLinkStatus] = useState(/^[A-Za-z0-9_-]{43}$/.test(token) ? 'CHECKING' : 'INVALID')
  const [retryCheck, setRetryCheck] = useState(0)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmation, setShowConfirmation] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [complete, setComplete] = useState(false)
  const [requestOpen, setRequestOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [requestBusy, setRequestBusy] = useState(false)
  const [requestMessage, setRequestMessage] = useState('')
  const [requestError, setRequestError] = useState('')
  async function requestReplacement(event) {
    event.preventDefault()
    if (requestBusy) return
    setRequestBusy(true)
    setRequestError('')
    try {
      await requestStaffInvitation(email.trim())
      setRequestMessage('If your account is eligible, a new invitation will be emailed to you.')
    } catch {
      setRequestError('Unable to request an invitation. Please try again later.')
    } finally {
      setRequestBusy(false)
    }
  }
  useEffect(() => {
    // Keep the invitation out of the address bar after loading; it stays only in component memory.
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }, [])
  useEffect(() => {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return
    let cancelled = false
    let timer
    checkStaffInvitation(token).then(result => {
      if (cancelled) return
      setLinkStatus(result.status)
      if (result.status === 'VALID') {
        const remaining = Date.parse(result.expiresAt) - Date.now()
        if (Number.isFinite(remaining)) timer = setTimeout(() => setLinkStatus('EXPIRED'), Math.max(0, Math.min(remaining, 2147483647)))
      }
    }).catch(() => { if (!cancelled) setLinkStatus('ERROR') })
    return () => { cancelled = true; clearTimeout(timer) }
  }, [token, retryCheck])

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s])\S{8,16}$/.test(password)) {
      setError('Use 8–16 characters with uppercase, lowercase, a number and a symbol.'); return
    }
    if (password !== confirmation) { setError('The passwords do not match.'); return }
    setBusy(true)
    try {
      await acceptStaffInvitation(token, password)
      setPassword('')
      setConfirmation('')
      setComplete(true)
    } catch (failure) {
      setRetryCheck(value => value + 1)
      setError(failure.message || 'Unable to finish account setup. Ask your administrator to resend the invitation.')
    } finally {
      setBusy(false)
    }
  }
  return <main className={styles.page}>
    <Link to="/" aria-label="SwiftDrop home"><Logo tone="dark" /></Link>
    <section className={styles.card}>
      <h1>{complete ? 'Your staff account is ready' : 'Set up your staff account'}</h1>
      {complete ? <div role="status">
        <p>Your email is verified and your password has been set. You can now sign in with your invited email address.</p>
        <p>If you are already signed in to another account, sign out before switching accounts.</p>
        <Button to="/login">Go to sign in</Button>
      </div> : linkStatus === 'CHECKING' ? <p role="status">Checking your invitation…</p>
      : linkStatus === 'ERROR' ? <><p role="alert">Unable to check your invitation. Please try again.</p><Button onClick={() => { setLinkStatus('CHECKING'); setRetryCheck(value => value + 1) }}>Try again</Button></>
      : linkStatus === 'EXPIRED' ? <p role="alert">Your invitation link has expired. Request a new invitation below to set up your account.</p>
      : linkStatus !== 'VALID' ? <>
        <p role="alert">This invitation link is missing, invalid or already used. Open the complete link from your invitation email, or ask your administrator to resend it.</p>
        <Link to="/login">Back to sign in</Link>
      </> : <form onSubmit={submit}>
        <p>Choose your own password to activate your courier or dispatcher account.</p>
        <p id="staff-password-help">Use 8–16 characters with uppercase, lowercase, a number and a symbol.</p>
        <label htmlFor="staff-new-password">New password</label>
        <div className={styles.passwordField}>
          <input id="staff-new-password" type={showPassword ? "text" : "password"} autoComplete="new-password" aria-describedby="staff-password-help" required minLength={8} maxLength={16}
            value={password} disabled={busy} onChange={event => setPassword(event.target.value)} />
          <button type="button" className={styles.visibility} aria-label={showPassword ? "Hide new password" : "Show new password"} aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>{showPassword ? "Hide" : "Show"}</button>
        </div>
        <label htmlFor="staff-confirm-password">Confirm password</label>
        <div className={styles.passwordField}>
          <input id="staff-confirm-password" type={showConfirmation ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={16}
            value={confirmation} disabled={busy} onChange={event => setConfirmation(event.target.value)} />
          <button type="button" className={styles.visibility} aria-label={showConfirmation ? "Hide confirm password" : "Show confirm password"} aria-pressed={showConfirmation} onClick={() => setShowConfirmation(value => !value)}>{showConfirmation ? "Hide" : "Show"}</button>
        </div>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <Button type="submit" disabled={busy} fullWidth>{busy ? 'Setting up account…' : 'Set password and activate account'}</Button>
      </form>}
      {!complete && linkStatus === 'EXPIRED' && <div className={styles.requestSection}>
        {!requestOpen ? <button type="button" className={styles.requestLink} onClick={() => setRequestOpen(true)}>Request a new invitation</button>
          : <form onSubmit={requestReplacement}>
            <h2>Request a new invitation</h2>
            <label htmlFor="staff-invitation-email">Email address</label>
            <input id="staff-invitation-email" type="email" autoComplete="email" maxLength={255} required
              value={email} disabled={requestBusy || !!requestMessage} onChange={event => setEmail(event.target.value)} />
            {requestMessage ? <p role="status">{requestMessage}</p> : <Button type="submit" disabled={requestBusy} fullWidth>{requestBusy ? 'Requesting…' : 'Send request'}</Button>}
            {requestError && <p role="alert" className={styles.error}>{requestError}</p>}
          </form>}
      </div>}
    </section>
  </main>
}
