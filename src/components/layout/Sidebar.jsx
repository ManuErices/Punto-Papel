import { NavLink } from 'react-router-dom'
import { useState, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { getLowStockProducts } from '../../firebase/products'
import { useAuth } from '../../context/AuthContext'

const NAV = [
  {
    section: 'Principal',
    items: [
      { to: '/',    label: 'Dashboard',      icon: <IconDashboard /> },
      { to: '/pos', label: 'Punto de venta', icon: <IconPOS /> },
    ],
  },
  {
    section: 'Gestión',
    items: [
      { to: '/inventario',   label: 'Inventario',   icon: <IconInventory /> },
      { to: '/compras',      label: 'Compras',       icon: <IconPurchases />, admin: true },
      { to: '/proveedores',  label: 'Proveedores',  icon: <IconSuppliers />, admin: true },
      { to: '/tesoreria',    label: 'Tesorería',     icon: <IconTreasury /> },
    ],
  },
  {
    section: 'SII',
    items: [
      { to: '/importar-sii', label: 'Importar SII', icon: <IconSII />, admin: true },
    ],
  },
  {
    section: 'Análisis',
    items: [
      { to: '/reportes', label: 'Reportes', icon: <IconReports />, admin: true },
      { to: '/marketing', label: 'Marketing', icon: <IconMarketing />, admin: true },
    ],
  },
  {
    section: 'Ajustes',
    items: [
      { to: '/usuarios', label: 'Usuarios', icon: <IconSuppliers />, admin: true },
    ],
  },
]

export default function Sidebar({ open, onNavigate }) {
  const { isAdmin } = useAuth()
  const { pathname } = useLocation()
  const [lowStockCount, setLowStockCount] = useState(0)

  // Se vuelve a contar al cambiar de pantalla, como máximo una vez cada 5 minutos
  const [checkedAt, setCheckedAt] = useState(0)
  useEffect(() => {
    if (Date.now() - checkedAt < 5 * 60 * 1000) return
    setCheckedAt(Date.now())
    getLowStockProducts().then((items) => setLowStockCount(items.length)).catch(() => {})
  }, [pathname])

  const nav = NAV
    .map((s) => ({ ...s, items: s.items.filter((i) => isAdmin || !i.admin) }))
    .filter((s) => s.items.length > 0)

  return (
    <>
    {open && <div onClick={onNavigate} className="md:hidden fixed inset-0 top-[54px] z-30 bg-black/50" />}
    <aside className={`w-[220px] md:w-[200px] shrink-0 flex-col overflow-y-auto
      bg-white dark:bg-[#111119] md:dark:bg-white/[0.02]
      border-r border-black/[0.07] dark:border-white/[0.06]
      py-3 px-2 ${open ? 'flex fixed left-0 top-[54px] bottom-0 z-40' : 'hidden'} md:flex md:static`}>
      {nav.map(({ section, items }) => (
        <div key={section}>
          <p className="text-[10px] uppercase tracking-widest px-3 py-2 pt-4
            text-gray-400 dark:text-white/25">
            {section}
          </p>
          {items.map(({ to, label, icon }) => (
            <NavLink key={to} to={to} end={to === '/'} onClick={onNavigate}>
              {({ isActive }) => (
                <div className={`flex items-center gap-2.5 px-3 py-2 rounded-lg mb-0.5 text-[13px]
                  transition-all duration-150 cursor-pointer
                  ${isActive
                    ? 'font-medium text-gray-900 dark:text-white'
                    : 'text-gray-500 dark:text-white/45 hover:text-gray-800 dark:hover:text-white/80 hover:bg-gray-50 dark:hover:bg-white/[0.04]'
                  }`}
                  style={isActive ? {
                    background: 'linear-gradient(135deg,rgba(99,102,241,0.1),rgba(139,92,246,0.08))'
                  } : {}}>
                  <span
                    className="w-7 h-7 flex items-center justify-center rounded-[7px] shrink-0"
                    style={isActive
                      ? { background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }
                      : { background: 'rgba(0,0,0,0.05)' }
                    }>
                    <span className={isActive ? 'text-white' : 'text-gray-500 dark:text-white/50'}>
                      {icon}
                    </span>
                  </span>
                  <span className="flex-1">{label}</span>
                  {to === '/inventario' && lowStockCount > 0 && (
                    <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full
                      bg-amber-500/20 text-amber-600 dark:text-amber-400 min-w-[18px] text-center">
                      {lowStockCount}
                    </span>
                  )}
                </div>
              )}
            </NavLink>
          ))}
        </div>
      ))}
    </aside>
    </>
  )
}

function IconDashboard() {
  return <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="1" y="1" width="6" height="6" rx="1.5"/><rect x="9" y="1" width="6" height="6" rx="1.5"/><rect x="1" y="9" width="6" height="6" rx="1.5"/><rect x="9" y="9" width="6" height="6" rx="1.5"/></svg>
}
function IconPOS() {
  return <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M5 3V2M11 3V2M2 7h12"/></svg>
}
function IconInventory() {
  return <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M2 4h12M2 8h8M2 12h10"/></svg>
}
function IconPurchases() {
  return <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 3h10l-1 8H4L3 3z"/><path d="M6 11v2M10 11v2"/></svg>
}
function IconSuppliers() {
  return <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 14v-1a3 3 0 0 0-3-3H5a3 3 0 0 0-3 3v1"/><circle cx="7" cy="6" r="3"/><path d="M14 14v-1a3 3 0 0 0-2-2.83M11 3.13a3 3 0 0 1 0 5.74"/></svg>
}
function IconTreasury() {
  return <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="2" y="4" width="12" height="9" rx="1.5"/><path d="M5 4V3a1 1 0 011-1h4a1 1 0 011 1v1"/></svg>
}
function IconSII() {
  return <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M8 2v8M5 7l3 3 3-3"/><path d="M3 13h10"/></svg>
}
function IconReports() {
  return <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M2 12l3-4 3 2 3-5 3 3"/></svg>
}
function IconMarketing() {
  return <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M2 6v4h3l7 3V3L5 6H2z"/><path d="M5 10v3"/></svg>
}
