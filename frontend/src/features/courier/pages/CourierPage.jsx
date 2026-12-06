import { useEffect, useState } from 'react'
import { ArrowLeft, Bell, ChevronRight, CircleUserRound, MapPin, Package, RefreshCw } from 'lucide-react'
import { Link, Outlet, useParams } from 'react-router-dom'
import { request } from '@/shared/api/httpClient'
import Button from '@/shared/components/ui/Button'
import EmptyState from '@/shared/components/ui/EmptyState'
import Spinner from '@/shared/components/ui/Spinner'
import StatusBadge from '@/shared/components/ui/StatusBadge'
import { ROUTES } from '@/shared/config/routes'
import Sidebar from '@/shared/layouts/components/Sidebar'
import Topbar from '@/shared/layouts/components/Topbar'
import layout from '@/shared/layouts/CustomerLayout.module.css'
import DeliveryActions from './DeliveryActions'
import styles from './CourierPage.module.css'

const dateFormat = new Intl.DateTimeFormat('en-LK', {
  timeZone: 'Asia/Colombo', weekday: 'long', day: 'numeric', month: 'long',
})

const courierNavigation = [
  { label: 'My Deliveries', to: ROUTES.courier, icon: Package },
  { label: 'Notifications', to: ROUTES.notifications, icon: Bell },
  { label: 'My Account', to: '/profile', icon: CircleUserRound },
]

export function CourierLayout({ children }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false)

  return (
    <div className={layout.shell}>
      <Sidebar
        isOpen={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
        items={courierNavigation}
        homeTo={ROUTES.courier}
        label="Courier"
      />
      <div className={layout.content}>
        <Topbar onOpenMenu={() => setIsMenuOpen(true)} isMenuOpen={isMenuOpen} />
        <main className={layout.main}>
          <div className={styles.main}>{children ?? <Outlet />}</div>
        </main>
      </div>
    </div>
  )
}

export default function CourierPage() {
  const { parcelId } = useParams()
  return <DeliveryContent key={parcelId ?? 'today'} parcelId={parcelId} />
}

function DeliveryContent({ parcelId }) {
  const [result, setResult] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const path = parcelId ? `/courier/parcels/${encodeURIComponent(parcelId)}` : '/courier/deliveries/today'

  useEffect(() => {
    const controller = new AbortController()
    request(path, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResult(data) })
      .catch((error) => { if (!controller.signal.aborted) setLoadError(error.message) })
    return () => controller.abort()
  }, [path, attempt])

  function reload() {
    setResult(null)
    setLoadError('')
    setAttempt((value) => value + 1)
  }

  return (
    <>
      {parcelId && (
        <Link to={ROUTES.courier} className={styles.back}><ArrowLeft size={17} /> Today’s deliveries</Link>
      )}
      <div className={styles.heading}>
        <div>
          <p className={styles.date}>{parcelId ? 'Courier delivery' : dateFormat.format(new Date())}</p>
          <h1>{parcelId ? result?.trackingNumber ?? 'Parcel details' : 'Today’s deliveries'}</h1>
        </div>
        {!parcelId && <Button variant="secondary" icon={RefreshCw} onClick={reload}>Refresh</Button>}
      </div>
      {loadError && (
        <div className={styles.card} role="alert">
          <p>{loadError}</p><Button variant="secondary" onClick={reload}>Try again</Button>
        </div>
      )}
      {!result && !loadError && <Spinner label={parcelId ? 'Loading parcel details…' : 'Loading deliveries…'} />}
      {result && (parcelId ? (
        <>
          <article className={styles.card}>
            <div className={styles.row}><h2>Delivery details</h2><StatusBadge status={result.status} /></div>
            <dl className={styles.details}>
              <div><dt>Pickup</dt><dd>{result.senderName}<br />{result.pickupAddress}<br />{result.pickupCity}</dd></div>
              <div><dt>Drop-off</dt><dd>{result.recipientName}<br />{result.dropoffAddress}<br />{result.dropoffCity}</dd></div>
              {result.recipientPhone && <div><dt>Recipient phone</dt><dd><a href={`tel:${result.recipientPhone}`}>{result.recipientPhone}</a></dd></div>}
              {result.scheduledDate && <div><dt>Delivery date</dt><dd>{result.scheduledDate}</dd></div>}
            </dl>
          </article>
          <DeliveryActions parcel={result} onStatusChange={(status) => setResult({ ...result, status })} />
        </>
      ) : (
        result.length ? (
          <ul className={styles.list}>
            {result.map((parcel) => (
              <li key={parcel.parcelId}>
                <Link to={ROUTES.courierParcel(parcel.parcelId)} className={styles.delivery}>
                  <span className={styles.parcelIcon}><Package size={22} aria-hidden="true" /></span>
                  <span className={styles.summary}>
                    <strong>{parcel.trackingNumber}</strong>
                    <span>{parcel.recipientName}</span>
                    <span className={styles.location}><MapPin size={14} aria-hidden="true" /> {parcel.dropoffCity}</span>
                  </span>
                  <StatusBadge status={parcel.status} />
                  <ChevronRight className={styles.chevron} size={17} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className={styles.card}>
            <EmptyState icon={Package} title="No deliveries scheduled today">
              New assignments scheduled for today will appear here.
            </EmptyState>
          </div>
        )
      ))}
    </>
  )
}
