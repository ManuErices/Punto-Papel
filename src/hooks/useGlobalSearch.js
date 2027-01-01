import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '../context/AuthContext'
import { matchesSearch } from '../lib/text'
import { collection, getDocs, query, orderBy, limit } from 'firebase/firestore'
import { db } from '../firebase/config'
import { linkSuppliers } from '../lib/supplierLinks'
import { normalizePurchase } from '../lib/rcvItems'

const EMPTY = { products: [], sales: [], purchases: [], suppliers: [] }
// Pasado este tiempo se vuelve a leer, para no mostrar stock o ventas antiguas
const CACHE_MS = 2 * 60 * 1000

export function useGlobalSearch() {
  const { isAdmin } = useAuth()
  const [isOpen, setIsOpen]     = useState(false)
  const [term, setTerm]         = useState('')
  const [results, setResults]   = useState(EMPTY)
  const [loading, setLoading]   = useState(false)
  const [cache, setCache]       = useState(null)

  const [error, setError]       = useState(false)

  // Carga todo en cache al abrir
  const loadCache = useCallback(async () => {
    if (cache && Date.now() - cache.at < CACHE_MS) return
    setLoading(true)
    setError(false)
    try {
    const none = { docs: [] }
    const [prodSnap, salesSnap, purchSnap, suppSnap] = await Promise.all([
      getDocs(query(collection(db, 'products'), orderBy('name'), limit(3000))),
      getDocs(query(collection(db, 'sales'), orderBy('createdAt', 'desc'), limit(200))),
      isAdmin ? getDocs(query(collection(db, 'purchases'), orderBy('createdAt', 'desc'), limit(200))) : none,
      isAdmin ? getDocs(query(collection(db, 'suppliers'), orderBy('name'))) : none,
    ])
    const purchases = purchSnap.docs.map((d) => normalizePurchase({ id: d.id, ...d.data() }))
    setCache({
      at:        Date.now(),
      products:  prodSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      sales:     salesSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((s) => s.status !== 'void'),
      purchases,
      suppliers: linkSuppliers(suppSnap.docs.map((d) => ({ id: d.id, ...d.data() })), purchases),
    })
    } catch (err) {
      console.error(err)
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [cache, isAdmin])

  const open = useCallback(async () => {
    setIsOpen(true)
    await loadCache()
  }, [loadCache])

  const close = useCallback(() => {
    setIsOpen(false)
    setTerm('')
    setResults(EMPTY)
  }, [])

  // Buscar cuando cambia el término
  useEffect(() => {
    if (!cache || !term.trim()) {
      setResults(EMPTY)
      return
    }
    const names = (items) => items?.map((i) => i.name).join(' ')
    setResults({
      products:  cache.products.filter((p) => matchesSearch(term, p.name, p.category, p.barcode)).slice(0, 6),
      sales:     cache.sales.filter((s) => matchesSearch(term, names(s.items), String(s.receipt || ''))).slice(0, 4),
      purchases: cache.purchases.filter((p) => matchesSearch(term, p.supplier, names(p.items), p.notes)).slice(0, 4),
      suppliers: cache.suppliers.filter((s) => matchesSearch(term, s.name, s.contact, s.category)).slice(0, 4),
    })
  }, [term, cache])

  // Atajo de teclado Cmd+K / Ctrl+K
  useEffect(() => {
    const handler = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        isOpen ? close() : open()
      }
      if (e.key === 'Escape' && isOpen) close()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isOpen, open, close])

  const totalResults =
    results.products.length + results.sales.length + results.purchases.length + results.suppliers.length

  return { isOpen, open, close, term, setTerm, results, loading, error, totalResults }
}
