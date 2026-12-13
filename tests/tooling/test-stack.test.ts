// Smoke test for the test stack: Vitest runs fast-check properties and
// fake-indexeddb provides IndexedDB in Node.
import 'fake-indexeddb/auto'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

describe('test stack', () => {
  it('runs fast-check properties', () => {
    fc.assert(
      fc.property(fc.array(fc.integer()), (xs) => {
        const sorted = [...xs].sort((a, b) => a - b)
        expect([...sorted].sort((a, b) => a - b)).toEqual(sorted)
      }),
    )
  })

  it('provides IndexedDB through fake-indexeddb', async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('smoke', 1)
      req.onupgradeneeded = () => req.result.createObjectStore('recs', { keyPath: 'id' })
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const tx = db.transaction('recs', 'readwrite', { durability: 'strict' })
    tx.objectStore('recs').put({ id: 'a', f: { title: 'x' } })
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    const rec = await new Promise<unknown>((resolve, reject) => {
      const req = db.transaction('recs').objectStore('recs').get('a')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    expect(rec).toEqual({ id: 'a', f: { title: 'x' } })
    db.close()
  })
})
