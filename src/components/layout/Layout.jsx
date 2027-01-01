import Topbar from './Topbar'
import Sidebar from './Sidebar'
import HelpPanel from '../HelpPanel'
import { useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { sectionVars } from '../../lib/sections'

export default function Layout() {
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false) // solo en celular

  return (
    <div className="flex flex-col h-screen bg-white dark:bg-[#0b1120]">
      <Topbar onMenu={() => setMenuOpen((v) => !v)} />
      <div className="flex flex-1 min-h-0">
        <Sidebar open={menuOpen} onNavigate={() => setMenuOpen(false)} />
        <main className="flex-1 min-w-0 overflow-auto p-3 pb-20 md:p-6 paper" style={sectionVars(pathname)}>
          <Outlet />
        </main>
      </div>
      <HelpPanel />
    </div>
  )
}
