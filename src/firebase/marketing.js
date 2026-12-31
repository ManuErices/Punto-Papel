import {
  collection, doc, updateDoc, query, orderBy, limit, onSnapshot, serverTimestamp,
} from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { db, functions } from './config'

const COL = 'marketing_posts'

export const subscribePosts = (cb, onError) =>
  onSnapshot(
    query(collection(db, COL), orderBy('createdAt', 'desc'), limit(200)),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError
  )

// Las ideas quedan guardadas en el servidor y llegan por subscribePosts
export const suggestPosts = async (data) =>
  (await httpsCallable(functions, 'suggestPosts', { timeout: 300000 })(data)).data

// Devuelve la foto lista para usar como src de una imagen
export const generatePostPhoto = async (data) => {
  const { data: img } = await httpsCallable(functions, 'generatePostPhoto', { timeout: 180000 })(data)
  return `data:${img.mimeType};base64,${img.data}`
}

export const updatePost = (id, data) =>
  updateDoc(doc(db, COL, id), { ...data, updatedAt: serverTimestamp() })

// Se guarda el texto tal como salió, porque los precios cambian después
export const markPublished = (id, publishedText, userId) =>
  updatePost(id, { status: 'publicado', publishedText, publishedBy: userId, publishedAt: serverTimestamp() })
