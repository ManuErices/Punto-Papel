import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore'
import { db } from './config'

// Configuración compartida entre todos los equipos (antes algunas de estas
// cosas quedaban guardadas solo en el navegador donde se escribieron)
const REF = () => doc(db, 'config', 'general')

export const getSettings = async () => {
  const snap = await getDoc(REF())
  return snap.exists() ? snap.data() : {}
}

export const saveSettings = (data) =>
  setDoc(REF(), { ...data, updatedAt: serverTimestamp() }, { merge: true })
