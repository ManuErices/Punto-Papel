import Topbar from './Topbar'
import Sidebar from './Sidebar'
import HelpPanel from '../HelpPanel'
import { useState } from 'react'
import { Outlet } from 'react-router-dom'

export default function Layout() {
  const [menuOpen, setMenuOpen] = useState(false) // solo en celular

  return (
    <div className="flex flex-col h-screen bg-[#f4f4f8] dark:bg-[#09090f] transition-colors duration-200">
      <Topbar onMenu={() => setMenuOpen((v) => !v)} />
      <div className="flex flex-1 min-h-0">
        <Sidebar open={menuOpen} onNavigate={() => setMenuOpen(false)} />
        <main className="flex-1 min-w-0 overflow-auto p-3 pb-20 md:p-6 bg-[#f4f4f8] dark:bg-[#09090f]">
          <Outlet />
        </main>
      </div>
      <HelpPanel />
    </div>
  )
}
