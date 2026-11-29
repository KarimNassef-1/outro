import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'
import type { DocumentData } from 'firebase/firestore'
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import { db, storage } from './firebase'

export type Category = {
  id: string
  name: string
  description: string
  imageUrl: string
  active: boolean
  displayOrder: number
}

export type Design = {
  id: string
  categoryId: string
  name: string
  description: string
  imageUrl: string
  active: boolean
  displayOrder: number
}

export type Faculty = {
  id: string
  name: string
  nameAr: string
  active: boolean
  displayOrder: number
}

export type CampaignSettings = {
  votingOpen: boolean
  resultsEnabled: boolean
  campaignTitle: string
  campaignDescription: string
}

export type Submission = {
  id: string
  submissionId: string
  fullName: string
  universityId: string
  facultyName: string
  mobileNumber: string
  apparelType: string
  designId: string
  designName: string
  designImageUrl: string
  size: string
  createdAt: { toDate?: () => Date } | Date | null
}
export type VoteChoice = { categoryId: string; designId: string; designName: string; designImageUrl: string; size: string }
export type PublicVoteCounts = Record<string, { total: number; designs: Record<string, number> }>

type Listener<T> = (value: T) => void
type ErrorListener = (error: Error) => void

const requireDb = () => {
  if (!db) throw new Error('Firebase is not configured.')
  return db
}

const toCategory = (id: string, data: DocumentData): Category => ({
  id,
  name: String(data.name ?? ''),
  description: String(data.description ?? ''),
  imageUrl: String(data.imageUrl ?? ''),
  active: data.isActive === true,
  displayOrder: Number(data.displayOrder ?? 0),
})

const toDesign = (id: string, data: DocumentData): Design => ({
  id,
  categoryId: String(data.categoryId ?? ''),
  name: String(data.name ?? ''),
  description: String(data.description ?? ''),
  imageUrl: String(data.imageUrl ?? ''),
  active: data.isActive === true,
  displayOrder: Number(data.displayOrder ?? 0),
})

const toFaculty = (id: string, data: DocumentData): Faculty => ({
  id,
  name: String(data.name ?? ''),
  nameAr: String(data.nameAr ?? ''),
  active: data.isActive === true,
  displayOrder: Number(data.displayOrder ?? 0),
})

const sortByDisplayOrder = <T extends { displayOrder: number; name: string }>(items: T[]) =>
  items.sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name))

export function watchActiveCategories(next: Listener<Category[]>, onError: ErrorListener) {
  const firestore = requireDb()
  return onSnapshot(
    query(collection(firestore, 'categories'), where('isActive', '==', true)),
    snapshot => next(sortByDisplayOrder(snapshot.docs.map(item => toCategory(item.id, item.data())))),
    onError,
  )
}

export function watchActiveDesigns(next: Listener<Design[]>, onError: ErrorListener) {
  const firestore = requireDb()
  return onSnapshot(
    query(collection(firestore, 'designs'), where('isActive', '==', true)),
    snapshot => next(sortByDisplayOrder(snapshot.docs.map(item => toDesign(item.id, item.data())))),
    onError,
  )
}

export function watchActiveFaculties(next: Listener<Faculty[]>, onError: ErrorListener) {
  const firestore = requireDb()
  return onSnapshot(
    query(collection(firestore, 'faculties'), where('isActive', '==', true)),
    snapshot => next(sortByDisplayOrder(snapshot.docs.map(item => toFaculty(item.id, item.data())))),
    onError,
  )
}

export function watchAdminCollection(
  name: 'categories' | 'designs' | 'faculties',
  next: Listener<Array<{ id: string } & DocumentData>>,
  onError: ErrorListener,
) {
  const firestore = requireDb()
  return onSnapshot(
    query(collection(firestore, name), orderBy('displayOrder')),
    snapshot => next(snapshot.docs.map(item => ({ id: item.id, ...item.data() }))),
    onError,
  )
}

export function watchSubmissions(next: Listener<Submission[]>, onError: ErrorListener) {
  const firestore = requireDb()
  return onSnapshot(
    query(collection(firestore, 'submissions'), orderBy('createdAt', 'desc')),
    snapshot => next(snapshot.docs.map(item => ({
      id: item.id,
      submissionId: String(item.data().submissionId ?? item.id),
      fullName: String(item.data().fullName ?? ''),
      universityId: String(item.data().universityId ?? ''),
      facultyName: String(item.data().facultyName ?? ''),
      mobileNumber: String(item.data().mobileNumber ?? ''),
      apparelType: String(item.data().apparelType ?? ''),
      designId: String(item.data().designId ?? ''),
      designName: String(item.data().designName ?? ''),
      designImageUrl: String(item.data().designImageUrl ?? ''),
      size: String(item.data().size ?? ''),
      createdAt: item.data().createdAt ?? null,
    }))),
    onError,
  )
}

export async function deleteSubmission(submissionId: string) {
  if (!submissionId) throw new Error('Missing submission ID.')
  const firestore = requireDb()
  await runTransaction(firestore, async transaction => {
    transaction.delete(doc(firestore, 'submissions', submissionId))
    transaction.delete(doc(firestore, 'publicVotes', submissionId))
  })
}

export function watchPublicVoteCounts(next: Listener<PublicVoteCounts>, onError: ErrorListener) {
  const firestore = requireDb()
  return onSnapshot(collection(firestore, 'publicVotes'), snapshot => {
    const counts: PublicVoteCounts = {}
    snapshot.docs.forEach(item => {
      const { categoryId, designId } = item.data()
      if (typeof categoryId !== 'string' || typeof designId !== 'string') return
      const category = counts[categoryId] ?? { total: 0, designs: {} }
      category.total += 1
      category.designs[designId] = (category.designs[designId] ?? 0) + 1
      counts[categoryId] = category
    })
    next(counts)
  }, onError)
}

export async function submitSparkVotes(input: {
  attemptId: string
  votes: VoteChoice[]
  fullName: string
  universityId: string
  facultyId: string
  facultyName: string
  mobileNumber: string
}) {
  const firestore = requireDb()
  if (!input.votes.length) throw new Error('Select at least one apparel item.')
  if (new Set(input.votes.map(vote => vote.categoryId)).size !== input.votes.length) {
    throw new Error('Choose only one design per apparel category.')
  }
  await runTransaction(firestore, async transaction => {
    const settingsRef = doc(firestore, 'settings', 'campaign')
    const settingsSnapshot = await transaction.get(settingsRef)
    if (!settingsSnapshot.exists() || settingsSnapshot.data().votingOpen !== true) {
      throw new Error('Voting is currently closed.')
    }

    const entries = input.votes.map(vote => {
      const voteId = `${input.attemptId}_${vote.categoryId}`
      return {
        vote,
        voteId,
        privateRef: doc(firestore, 'submissions', voteId),
        publicRef: doc(firestore, 'publicVotes', voteId),
      }
    })
    const existing = await Promise.all(entries.map(entry => transaction.get(entry.publicRef)))
    if (existing.every(snapshot => snapshot.exists())) return
    if (existing.some(snapshot => snapshot.exists())) {
      throw new Error('This vote attempt is incomplete. Start a fresh voting attempt.')
    }

    entries.forEach(({ vote, voteId, privateRef, publicRef }) => {
      transaction.set(privateRef, {
        submissionId: voteId,
        universityId: input.universityId,
        fullName: input.fullName,
        facultyId: input.facultyId,
        facultyName: input.facultyName,
        mobileNumber: input.mobileNumber,
        normalizedPhone: input.mobileNumber,
        apparelType: vote.categoryId,
        designId: vote.designId,
        designName: vote.designName,
        designImageUrl: vote.designImageUrl,
        size: vote.size,
        status: 'completed',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      transaction.set(publicRef, {
        categoryId: vote.categoryId,
        designId: vote.designId,
        size: vote.size,
        createdAt: serverTimestamp(),
      })
    })
  })
}

export function watchCampaignSettings(next: Listener<CampaignSettings | null>, onError: ErrorListener) {
  const firestore = requireDb()
  return onSnapshot(
    doc(firestore, 'settings', 'campaign'),
    snapshot => {
      if (!snapshot.exists()) {
        next(null)
        return
      }
      const data = snapshot.data()
      next({
        votingOpen: data.votingOpen === true,
        resultsEnabled: data.resultsEnabled === true,
        campaignTitle: String(data.campaignTitle ?? ''),
        campaignDescription: String(data.campaignDescription ?? ''),
      })
    },
    onError,
  )
}

export async function saveDocument(
  name: 'categories' | 'designs' | 'faculties',
  id: string,
  values: Record<string, unknown>,
) {
  const firestore = requireDb()
  await setDoc(doc(firestore, name, id), {
    ...values,
    ...(name === 'categories' ? { categoryId: id } : {}),
    ...(name === 'designs' ? { designId: id } : {}),
    ...(name === 'faculties' ? { facultyId: id } : {}),
    updatedAt: serverTimestamp(),
  }, { merge: true })
}

export async function createDocument(
  name: 'categories' | 'designs' | 'faculties',
  values: Record<string, unknown>,
) {
  const firestore = requireDb()
  const collectionRef = collection(firestore, name)
  const now = serverTimestamp()
  return addDoc(collectionRef, { ...values, createdAt: now, updatedAt: now })
}

export async function patchDocument(
  name: 'categories' | 'designs' | 'faculties',
  id: string,
  values: Record<string, unknown>,
) {
  const firestore = requireDb()
  await updateDoc(doc(firestore, name, id), { ...values, updatedAt: serverTimestamp() })
}

export async function saveCampaignSettings(values: Partial<CampaignSettings>) {
  const firestore = requireDb()
  await setDoc(doc(firestore, 'settings', 'campaign'), {
    ...values,
    updatedAt: serverTimestamp(),
  }, { merge: true })
}

export async function uploadCampaignImage(file: File, path: string) {
  if (!storage) throw new Error('Firebase Storage is not configured.')
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG, or WebP image.')
  }
  if (file.size > 10 * 1024 * 1024) throw new Error('Images must be smaller than 10 MB.')
  const objectRef = ref(storage, path)
  await uploadBytes(objectRef, file, { contentType: file.type })
  return getDownloadURL(objectRef)
}

export function toDate(value: Submission['createdAt']) {
  if (value instanceof Date) return value
  if (value && typeof value.toDate === 'function') return value.toDate()
  return null
}
