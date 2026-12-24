import {
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  onAuthStateChanged,
} from 'firebase/auth'
import { auth } from './config'

export const login = (email, password) =>
  signInWithEmailAndPassword(auth, email, password)

export const resetPassword = (email) => sendPasswordResetEmail(auth, email)

export const logout = () => signOut(auth)

export const onAuth = (cb) => onAuthStateChanged(auth, cb)

export const getUserRole = async (user) => {
  if (!user) return null
  const token = await user.getIdTokenResult()
  // Sin rol asignado se mantiene el acceso completo: solo se limita a quien
  // tenga el rol 'operador' puesto explícitamente
  return token.claims.role || 'admin'
}