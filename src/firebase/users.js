import { httpsCallable } from 'firebase/functions'
import { functions } from './config'

export const listUsers   = async () => (await httpsCallable(functions, 'listUsers')()).data.users
export const setUserRole = (uid, role) => httpsCallable(functions, 'setUserRole')({ uid, role })
