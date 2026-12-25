import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { HELP_CONTENT } from '../lib/helpContent'

export default function HelpPanel() {
  const [isOpen, setIsOpen] = useState(false)
  const { isAdmin }         = useAuth()
  const location            = useLocation()
  const content             = HELP_CONTENT[location.pathname]

  if (!content) return null

  return (
    <>
      {/* Floating help button */}
      <button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 right-6 z-40 w-10 h-10 rounded-full
          text-white text-sm font-semibold shadow-lg
          flex items-center justify-center
          hover:scale-110 active:scale-95 transition-transform"
        style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}
        title="Ayuda — ¿Cómo funciona esta pantalla?"
      >
        ?
      </button>

      {/* Panel overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-end"
          onClick={(e) => e.target === e.currentTarget && setIsOpen(false)}
          style={{ background: 'rgba(0,0,0,0.5)' }}
        >
          <div className="w-full sm:w-[400px] h-[85vh] sm:h-screen
            bg-white dark:bg-[#141420]
            border-l border-t sm:border-t-0 border-black/[0.08] dark:border-white/[0.1]
            flex flex-col overflow-hidden
            rounded-t-2xl sm:rounded-none">

            {/* Header */}
            <div className="flex items-start justify-between p-5
              border-b border-black/[0.07] dark:border-white/[0.07] shrink-0">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0
                  text-white text-sm font-semibold mt-0.5"
                  style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
                  ?
                </div>
                <div>
                  <h2 className="text-[14px] font-semibold text-gray-900 dark:text-white leading-tight">
                    {content.title}
                  </h2>
                  <p className="text-[11px] text-gray-400 dark:text-white/30 mt-0.5">
                    Guía de uso paso a paso
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsOpen(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center
                  bg-black/[0.05] dark:bg-white/[0.07]
                  text-gray-500 dark:text-white/50
                  hover:bg-black/[0.09] dark:hover:bg-white/[0.12]
                  text-sm transition-colors shrink-0">
                ✕
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-5">
              {content.sections.filter((s) => isAdmin || !s.admin).map((section, i) => (
                <div key={i}>
                  <h3 className="text-[12px] font-semibold text-gray-900 dark:text-white mb-2 flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full flex items-center justify-center shrink-0
                      text-white text-[10px] font-semibold"
                      style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
                      {i + 1}
                    </span>
                    {section.heading}
                  </h3>

                  {section.text && (
                    <p className="text-[12px] text-gray-600 dark:text-white/60 leading-relaxed pl-7">
                      {section.text}
                    </p>
                  )}

                  {section.items && (
                    <ul className="flex flex-col gap-1.5 pl-7">
                      {section.items.map((item, j) => (
                        <li key={j} className="flex items-start gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 dark:bg-indigo-500
                            shrink-0 mt-1.5" />
                          <span className="text-[12px] text-gray-600 dark:text-white/60 leading-relaxed">
                            {item}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}

              {/* Footer tip */}
              <div className="rounded-xl p-3 mt-2
                bg-indigo-500/[0.07] dark:bg-indigo-500/[0.1]
                border border-indigo-500/20">
                <p className="text-[11px] text-indigo-600 dark:text-indigo-400 leading-relaxed">
                  💡 Si tienes dudas sobre algo que no está aquí, anótalo y consulta con el encargado.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
