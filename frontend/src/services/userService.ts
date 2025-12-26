import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
  type Timestamp,
} from 'firebase/firestore'
import { type User } from 'firebase/auth'
import { db } from '../lib/firebase'

export interface UserProfile {
  uid: string
  email: string | null
  displayName: string | null
  photoURL: string | null
  createdAt: Timestamp
  lastLogin: Timestamp
}

export async function createOrUpdateUser(user: User): Promise<UserProfile> {
  const userRef = doc(db, 'users', user.uid)
  const userSnap = await getDoc(userRef)

  if (!userSnap.exists()) {
    const newUser: Omit<UserProfile, 'createdAt' | 'lastLogin'> & {
      createdAt: ReturnType<typeof serverTimestamp>
      lastLogin: ReturnType<typeof serverTimestamp>
    } = {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      photoURL: user.photoURL,
      createdAt: serverTimestamp(),
      lastLogin: serverTimestamp(),
    }
    await setDoc(userRef, newUser)
    return {
      ...newUser,
      createdAt: { seconds: Date.now() / 1000, nanoseconds: 0 } as Timestamp,
      lastLogin: { seconds: Date.now() / 1000, nanoseconds: 0 } as Timestamp,
    }
  }

  await updateDoc(userRef, {
    lastLogin: serverTimestamp(),
    displayName: user.displayName,
    photoURL: user.photoURL,
  })

  return userSnap.data() as UserProfile
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const userRef = doc(db, 'users', uid)
  const userSnap = await getDoc(userRef)

  if (!userSnap.exists()) {
    return null
  }

  return userSnap.data() as UserProfile
}
