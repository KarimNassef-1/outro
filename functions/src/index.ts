import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { initializeApp, getApps } from 'firebase-admin/app'
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore'
import { randomUUID, createHmac } from 'node:crypto'

if (!getApps().length) initializeApp()
const db = getFirestore()

const normalizePhone = (raw: unknown) => {
  const value = String(raw ?? '').replace(/[^\d+]/g, '')
  if (/^01\d{9}$/.test(value)) return '+20' + value.slice(1)
  if (/^1\d{9}$/.test(value)) return '+20' + value
  if (/^00201\d{9}$/.test(value)) return '+20' + value.slice(4)
  if (/^\+201\d{9}$/.test(value)) return value
  throw new HttpsError('invalid-argument', 'A valid Egyptian mobile number is required.')
}

export const submitVote = onCall({region:'us-central1', cors:true, enforceAppCheck:true}, async (request) => {
  if (!request.auth && process.env.ENFORCE_AUTH === 'true') throw new HttpsError('unauthenticated','Authentication required.')
  const data = request.data as Record<string, unknown>
  const fullName = String(data.fullName ?? '').trim()
  const universityId = String(data.universityId ?? '').trim()
  const facultyName = String(data.facultyName ?? '').trim()
  const rawVotes = data.votes
  if (!Array.isArray(rawVotes) || rawVotes.length < 1 || rawVotes.length > 10) {
    throw new HttpsError('invalid-argument','Select at least one apparel design.')
  }
  const votes = rawVotes.map((vote: unknown) => {
    if (!vote || typeof vote !== 'object') throw new HttpsError('invalid-argument','Invalid apparel selection.')
    const selection = vote as Record<string, unknown>
    const categoryId = String(selection.categoryId ?? '')
    const designId = String(selection.designId ?? '')
    const size = String(selection.size ?? '')
    if (!categoryId || !designId) throw new HttpsError('invalid-argument','Each apparel selection needs a category and design.')
    if (!['XS','S','M','L','XL','XXL'].includes(size)) throw new HttpsError('invalid-argument','Choose a valid size for each apparel selection.')
    return {categoryId,designId,size}
  })
  if (new Set(votes.map(vote => vote.categoryId)).size !== votes.length) {
    throw new HttpsError('invalid-argument','Choose only one design per apparel category.')
  }
  const normalizedPhone = normalizePhone(data.mobileNumber)
  if (fullName.length < 2 || universityId.length < 2 || universityId.length > 40 || facultyName.length < 2) {
    throw new HttpsError('invalid-argument','Complete all student details, including a valid university ID.')
  }

  const idempotencyKey = data.idempotencyKey
  if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 8 || idempotencyKey.length > 200) {
    throw new HttpsError('invalid-argument','A valid vote request key is required.')
  }
  const idempotencyRef = db.collection('submissionKeys').doc(createHmac('sha256','ecu-vote').update(idempotencyKey).digest('hex'))
  const settingsRef = db.collection('settings').doc('campaign')

  let results: Record<string,{categoryTotal:number;designVotes:Record<string,number>}> | null = null
  await db.runTransaction(async tx => {
    const seenSnapshot = await tx.get(idempotencyRef)
    if (seenSnapshot.exists) {
      const existingResults = seenSnapshot.data()?.results
      if (existingResults) results = existingResults
      return
    }
    const settings = await tx.get(settingsRef)
    if (!settings.exists || settings.data()?.votingOpen !== true) throw new HttpsError('failed-precondition','Voting is currently closed.')

    const records = await Promise.all(votes.map(async vote => {
      const categoryRef = db.collection('categories').doc(vote.categoryId)
      const designRef = db.collection('designs').doc(vote.designId)
      const statsRef = db.collection('votingStats').doc(vote.categoryId)
      const [category,design,stats] = await Promise.all([tx.get(categoryRef),tx.get(designRef),tx.get(statsRef)])
      if (!category.exists || category.data()?.isActive !== true) throw new HttpsError('failed-precondition','A selected category is not active.')
      if (!design.exists || design.data()?.isActive !== true || design.data()?.categoryId !== vote.categoryId) {
        throw new HttpsError('failed-precondition','A selected design is not active for its category.')
      }
      return {vote,design,stats,statsRef}
    }))

    const batchResults:Record<string,{categoryTotal:number;designVotes:Record<string,number>}> = {}
    const now = Timestamp.now()
    records.forEach(({vote,design,stats,statsRef}) => {
      const currentStats = stats.exists ? stats.data()! : {totalVotes:0,designVotes:{}}
      const designVotes = {...(currentStats.designVotes as Record<string,number> ?? {})}
      designVotes[vote.designId] = (designVotes[vote.designId] ?? 0) + 1
      const categoryTotal = (currentStats.totalVotes ?? 0) + 1
      const submissionId = randomUUID()
      tx.create(db.collection('submissions').doc(submissionId),{
        submissionId,fullName,universityId,facultyId:String(data.facultyId ?? ''),facultyName,mobileNumber:normalizedPhone,normalizedPhone,
        size:vote.size,
        apparelType:vote.categoryId,designId:vote.designId,designName:String(design.data()?.name ?? ''),
        designImageUrl:String(design.data()?.imageUrl ?? ''),createdAt:now,updatedAt:now,status:'completed',
      })
      tx.set(statsRef,{categoryId:vote.categoryId,totalVotes:categoryTotal,designVotes,lastUpdated:now},{merge:true})
      batchResults[vote.categoryId] = {categoryTotal,designVotes}
    })
    tx.set(idempotencyRef,{results:batchResults,createdAt:now})
    results = batchResults
  })
  return {success:true,results}
})

export const getResults = onCall({region:'us-central1',cors:true,enforceAppCheck:true}, async request => {
  throw new HttpsError('permission-denied','Results are only available in the successful submission response.')
})
