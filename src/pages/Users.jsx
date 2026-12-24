import { useState, useEffect } from 'react'
import { listUsers, setUserRole } from '../firebase/users'
import { useAuth } from '../context/AuthContext'
import { Card, Notice, Spinner, inputCls } from '../components/ui'

export default function Users() {
  const { user }              = useAuth()
  const [users, setUsers]     = useState(null)
  const [error, setError]     = useState('')
  const [changed, setChanged] = useState('')
  const [saving, setSaving]   = useState('')

  useEffect(() => {
    listUsers().then(setUsers).catch((err) => {
      console.error(err)
      setError('No se pudo cargar la lista de usuarios. Si es la primera vez que abres esta pantalla, falta publicar las funciones nuevas en Firebase.')
    })
  }, [])

  const handleRole = async (target, role) => {
    setSaving(target.uid); setError(''); setChanged('')
    try {
      await setUserRole(target.uid, role)
      setUsers((prev) => prev.map((u) => (u.uid === target.uid ? { ...u, role } : u)))
      setChanged(target.email)
    } catch (err) {
      console.error(err)
      setError(`No se pudo cambiar el rol: ${err.message}`)
    } finally {
      setSaving('')
    }
  }

  return (
    <div className="flex flex-col gap-4 max-w-2xl">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-gray-900 dark:text-white">Usuarios</h1>
        <p className="text-xs text-gray-400 dark:text-white/30 mt-0.5">
          Operador: vende, ve el inventario, hace inventariado y maneja la caja. No ve compras, proveedores, reportes ni SII.
        </p>
      </div>
      {error && <Notice variant="error">{error}</Notice>}
      {changed && <Notice variant="ok">Rol de {changed} cambiado. Esa persona debe cerrar sesión y volver a entrar para que se aplique.</Notice>}
      {!users && !error && <Spinner />}
      {users && (
        <Card className="p-0 overflow-hidden">
          {users.map((u) => (
            <div key={u.uid} className="flex items-center justify-between gap-3 px-4 py-3 border-b border-black/[0.05] dark:border-white/[0.05] last:border-none">
              <div className="min-w-0">
                <p className="text-[13px] text-gray-900 dark:text-white truncate">{u.email}</p>
                <p className="text-[11px] text-gray-400 dark:text-white/30">
                  {u.lastSignIn ? `Última entrada: ${new Date(u.lastSignIn).toLocaleDateString('es-CL')}` : 'Nunca ha entrado'}
                </p>
              </div>
              {u.uid === user.uid
                ? <span className="text-[12px] text-gray-400 dark:text-white/30">Administrador (tú)</span>
                : (
                  <select aria-label={`Rol de ${u.email}`} value={u.role} disabled={saving === u.uid}
                    onChange={(e) => handleRole(u, e.target.value)} className={inputCls}>
                    <option value="admin">Administrador</option>
                    <option value="operador">Operador</option>
                  </select>
                )}
            </div>
          ))}
        </Card>
      )}
    </div>
  )
}
