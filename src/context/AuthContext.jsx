import { createContext, useContext, useEffect, useState } from 'react'
import { onAuth, getUserRole } from '../firebase/auth'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser]       = useState(null)
  const [role, setRole]       = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const unsub = onAuth(async (u) => {
      // Si no se puede leer el rol se asume el más limitado
      const r = u ? await getUserRole(u).catch(() => 'operador') : null
      setRole(r)
      setUser(u)
      setLoading(false)
    })

    // Red de seguridad por si Firebase no responde. Con 5 segundos, una
    // conexión lenta mandaba al login teniendo la sesión abierta.
    const timeout = setTimeout(() => setLoading(false), 20000)

    return () => {
      unsub()
      clearTimeout(timeout)
    }
  }, [])

  return (
    <AuthContext.Provider value={{ user, role, isAdmin: role === 'admin', loading }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
