import assert from 'node:assert/strict'
import test from 'node:test'
import { homePathFor, onSessionChange } from './session.js'

for (const role of ['ADMIN', 'ROLE_ADMIN']) {
  test(`${role} lands at the shared operations entry`, () => {
    assert.equal(homePathFor({ role }), '/admin')
  })
}

for (const role of ['DISPATCHER', 'ROLE_DISPATCHER']) {
  test(`${role} lands in dispatch`, () => {
    assert.equal(homePathFor({ role }), '/dispatch')
  })
}

for (const role of ['CUSTOMER', 'ROLE_CUSTOMER']) {
  test(`${role} keeps the customer home`, () => {
    assert.equal(homePathFor({ role }), '/app')
  })
}

for (const role of ['COURIER', 'ROLE_COURIER']) {
  test(`${role} lands at the courier deliveries page`, () => {
    assert.equal(homePathFor({ role }), '/courier/deliveries')
  })
}

for (const role of ['MERCHANT', 'ROLE_MERCHANT']) {
  test(`${role} lands at the merchant portal`, () => {
    assert.equal(homePathFor({ role }), '/merchant')
  })
}

for (const role of ['UNKNOWN']) {
  test(`${role} keeps the profile fallback`, () => {
    assert.equal(homePathFor({ role }), '/profile')
  })
}

test('an absent user keeps the profile fallback', () => {
  assert.equal(homePathFor(null), '/profile')
})

test('other-tab account changes and sign-out update displayed session and unsubscribe cleanly', () => {
  const previousWindow = globalThis.window
  const previousStorage = globalThis.localStorage
  const handlers = new Map()
  const values = new Map()
  globalThis.window = {
    addEventListener: (name, callback) => handlers.set(name, callback),
    removeEventListener: (name, callback) => { if (handlers.get(name) === callback) handlers.delete(name) },
  }
  globalThis.localStorage = { getItem: key => values.get(key) ?? null }
  const received = []
  let unsubscribe
  try {
    unsubscribe = onSessionChange(session => received.push(session))
    values.set('swiftdrop_token', 'synthetic-customer-token')
    values.set('swiftdrop_user', JSON.stringify({ role: 'ROLE_CUSTOMER' }))
    handlers.get('storage')({ key: 'swiftdrop_user' })
    assert.equal(received.at(-1).user.role, 'ROLE_CUSTOMER')
    assert.equal(received.at(-1).accessToken, 'synthetic-customer-token')
    handlers.get('storage')({ key: 'unrelated-setting' })
    assert.equal(received.length, 1)
    values.set('swiftdrop_token', 'synthetic-admin-token')
    values.set('swiftdrop_user', JSON.stringify({ role: 'ROLE_ADMIN' }))
    handlers.get('focus')()
    assert.equal(received.at(-1).user.role, 'ROLE_ADMIN')
    values.clear()
    handlers.get('storage')({ key: null })
    assert.equal(received.at(-1).accessToken, null)
    assert.equal(received.at(-1).user, null)
    unsubscribe()
    assert.equal(handlers.size, 0)
  } finally {
    unsubscribe?.()
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousStorage === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previousStorage
  }
})
