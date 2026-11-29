import { useEffect, useMemo, useRef, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft, ArrowRight, Check, CheckCircle2, Download,
  Eye, LayoutDashboard, LockKeyhole, Menu, Search, Settings, Shirt,
  Trash2, Users, Vote, X
} from 'lucide-react'
import { BarChart, Bar, CartesianGrid, PieChart, Pie, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { auth, db, firebaseConfigured, signInWithEmailAndPassword, signOut, onAuthStateChanged, isAdminEmail } from './firebase'
import {
  createDocument, deleteSubmission, patchDocument, saveCampaignSettings, saveDocument,
  submitSparkVotes, toDate, uploadCampaignImage, watchActiveCategories,
  watchActiveDesigns, watchActiveFaculties, watchAdminCollection,
  watchCampaignSettings, watchPublicVoteCounts, watchSubmissions,
} from './campaignService'
import type { CampaignSettings, Category, Design, Faculty, PublicVoteCounts, Submission } from './campaignService'
import './App.css'
import './mobile.css'

type Survey = { categories: Category[]; designs: Record<string, Design>; sizes: Record<string,string>; universityId: string; name: string; facultyId: string; faculty: string; mobile: string; consent: boolean }
const apparelSizes = ['XS','S','M','L','XL','XXL']
const surveySteps = [['01','PIECES'],['02','DESIGNS'],['03','DETAILS'],['04','REVIEW']]

function Logo({ light=false }: {light?: boolean}) {
  return <div className={`brand ${light?'brand-light':''}`}><img className="ecu-logo" src="/assets/ecu-logo.png" alt="Egyptian Chinese University — Education New Era"/></div>
}

function Survey() {
  const [step,setStep] = useState(0)
  const [survey,setSurvey] = useState<Survey>({categories:[],designs:{},sizes:{},universityId:'',name:'',facultyId:'',faculty:'',mobile:'',consent:false})
  const [categories,setCategories] = useState<Category[]>([])
  const [allDesigns,setAllDesigns] = useState<Design[]>([])
  const [faculties,setFaculties] = useState<Faculty[]>([])
  const [campaign,setCampaign] = useState<CampaignSettings|null>(null)
  const [liveCounts,setLiveCounts] = useState<PublicVoteCounts>({})
  const [dataLoading,setDataLoading] = useState(true)
  const [dataError,setDataError] = useState('')
  const [submitting,setSubmitting] = useState(false)
  const [error,setError] = useState('')
  const [preview,setPreview] = useState<Design|null>(null)
  const [submittedFirstName,setSubmittedFirstName] = useState('')
  const restoredDraft = useRef(false)
  const facultyOptions = useMemo(() => {
    const name = 'Computers and Information Systems'
    if (faculties.some(faculty => faculty.name.trim().toLowerCase() === name.toLowerCase())) {
      return faculties
    }
    return [...faculties, {
      id: 'computers-and-information-systems',
      name,
      nameAr: '',
      active: true,
      displayOrder: faculties.length,
    }]
  },[faculties])
  const designsByCategory = useMemo(() => allDesigns.reduce<Record<string,Design[]>>((groups,design) => {
    groups[design.categoryId] = [...(groups[design.categoryId]||[]),design]
    return groups
  },{}),[allDesigns])
  const availableCategories = useMemo(
    () => categories.filter(category => (designsByCategory[category.id]||[]).length>0),
    [categories,designsByCategory],
  )
  const featuredDesigns=useMemo(()=>{
    const perCategory=3
    return availableCategories.slice(0,3).flatMap(category=>(designsByCategory[category.id]||[]).slice(0,perCategory).map(design=>({categoryName:category.name,design})))
  },[availableCategories,designsByCategory])

  useEffect(() => {
    if(!db) {
      setDataError('Firebase is not configured. Add project settings to .env.local.')
      setDataLoading(false)
      return
    }
    let readyCount=0
    const markReady=()=>{readyCount+=1;if(readyCount>=4)setDataLoading(false)}
    const reportError=(source:string)=>(err:Error)=>{setDataError(`${source}: ${err.message}`);setDataLoading(false)}
    const stops=[
      watchActiveCategories(value=>{setCategories(value);markReady()},reportError('Unable to read active apparel categories')),
      watchActiveDesigns(value=>{setAllDesigns(value);markReady()},reportError('Unable to read active designs')),
      watchActiveFaculties(value=>{setFaculties(value);markReady()},reportError('Unable to read active faculties')),
      watchCampaignSettings(value=>{setCampaign(value);markReady()},reportError('Unable to read campaign settings')),
      watchPublicVoteCounts(setLiveCounts,reportError('Unable to read public vote counts')),
    ]
    return ()=>stops.forEach(stop=>stop())
  },[])

  useEffect(() => {
    if(dataLoading||restoredDraft.current)return
    restoredDraft.current=true
    const saved = sessionStorage.getItem('ecu-survey')
    if(saved) {
      try {
        const draft = JSON.parse(saved) as {categories?:unknown;designs?:unknown;sizes?:unknown}
        const draftCategories = draft.categories
        const draftDesigns = draft.designs
        if(!Array.isArray(draftCategories)||!draftDesigns||typeof draftDesigns!=='object') {
          sessionStorage.removeItem('ecu-survey')
          return
        }
        const selectedCategories = availableCategories.filter(category =>
          draftCategories.some((item:unknown) => !!item && typeof item==='object' && 'id' in item && item.id===category.id),
        )
        const savedDesigns = draftDesigns as Record<string,unknown>
        const selectedDesigns:Record<string,Design> = {}
        selectedCategories.forEach(category => {
          const savedDesign = savedDesigns[category.id]
          if(!savedDesign||typeof savedDesign!=='object'||!('id' in savedDesign)) return
          const selected = (designsByCategory[category.id]||[]).find(design => design.id===savedDesign.id)
          if(selected) selectedDesigns[category.id]=selected
        })
        const savedSizes = draft.sizes && typeof draft.sizes === 'object' ? draft.sizes as Record<string,unknown> : {}
        const selectedSizes:Record<string,string> = {}
        selectedCategories.forEach(category => {
          const size = savedSizes[category.id]
          if(typeof size === 'string' && apparelSizes.includes(size)) selectedSizes[category.id]=size
        })
        setSurvey(current => ({...current,categories:selectedCategories,designs:selectedDesigns,sizes:selectedSizes}))
      } catch {
        sessionStorage.removeItem('ecu-survey')
      }
    }
  },[availableCategories,dataLoading,designsByCategory])
  useEffect(() => {
    if(step>0 && step<5) {
      sessionStorage.setItem('ecu-survey', JSON.stringify({categories:survey.categories,designs:survey.designs,sizes:survey.sizes}))
    }
  },[survey.categories,survey.designs,survey.sizes,step])

  const toggleCategory = (category:Category) => setSurvey(current => {
    const alreadySelected = current.categories.some(item => item.id === category.id)
    const selected = alreadySelected
      ? current.categories.filter(item => item.id !== category.id)
      : [...current.categories,category]
    const selectedDesigns = {...current.designs}
    const selectedSizes = {...current.sizes}
    if(alreadySelected) {
      delete selectedDesigns[category.id]
      delete selectedSizes[category.id]
    }
    return {...current,categories:selected,designs:selectedDesigns,sizes:selectedSizes}
  })

  const selectDesign = (categoryId:string,design:Design) => setSurvey(current => ({
    ...current,
    designs:{...current.designs,[categoryId]:design},
  }))
  const selectSize = (categoryId:string,size:string) => setSurvey(current => ({
    ...current,
    sizes:{...current.sizes,[categoryId]:size},
  }))

  const normalized = (value:string) => {
    let v=value.replace(/[^\d+]/g,'')
    if(v.startsWith('01')) v='+20'+v.slice(1)
    else if(v.startsWith('1')&&v.length===10) v='+20'+v
    return v
  }
  const maskPhone = (value:string) => {
    const digits=value.replace(/\D/g,'')
    const national=digits.startsWith('20')?'0'+digits.slice(2):digits
    return national.length>=7
      ? `${national.slice(0,3)}${'•'.repeat(national.length-6)}${national.slice(-3)}`
      : '••••'
  }
  const validPhone = /^(\+20|0020)?1[0125]\d{8}$/.test(normalized(survey.mobile))

  const continueToDesigns=()=>{
    if(!survey.categories.length){setError('Choose at least one apparel type before continuing.');return}
    setError('')
    setStep(2)
  }
  const continueToDetails=()=>{
    if(!survey.categories.length){setError('Choose an apparel type before continuing.');return}
    const missingSelections=survey.categories.map(category=>{
      const missing=[]
      if(!survey.designs[category.id])missing.push('a design')
      if(!survey.sizes[category.id])missing.push('a size')
      return missing.length?`${category.name}: choose ${missing.join(' and ')}.`:''
    }).filter(Boolean)
    if(missingSelections.length){setError(missingSelections.join(' '));return}
    setError('')
    setStep(3)
  }
  const continueToReview=()=>{
    const missing=[]
    if(!survey.name.trim())missing.push('your full name')
    if(!survey.universityId.trim())missing.push('your university ID')
    if(!survey.facultyId||!survey.faculty)missing.push('your faculty')
    if(!survey.mobile.trim())missing.push('your mobile number')
    else if(!validPhone)missing.push('a valid Egyptian mobile number')
    if(missing.length){setError(`Before continuing, enter ${missing.join(', ')}.`);return}
    setError('')
    setStep(4)
  }

  const submit = async () => {
    if(!campaign?.votingOpen) return setError('Voting is currently closed.')
    const missing=[]
    if(!survey.categories.length)missing.push('choose an apparel type')
    survey.categories.forEach(category=>{
      if(!survey.designs[category.id])missing.push(`choose a design for ${category.name}`)
      if(!survey.sizes[category.id])missing.push(`choose a size for ${category.name}`)
    })
    if(!survey.name.trim())missing.push('enter your full name')
    if(!survey.universityId.trim())missing.push('enter your university ID')
    if(!survey.facultyId||!survey.faculty)missing.push('select your faculty')
    if(!survey.mobile.trim())missing.push('enter your mobile number')
    else if(!validPhone)missing.push('enter a valid Egyptian mobile number')
    if(!survey.consent)missing.push('confirm the information and consent')
    if(missing.length)return setError(`Before submitting, ${missing.join('; ')}.`)
    setSubmitting(true); setError('')
    try {
      const attemptId = sessionStorage.getItem('ecu-vote-attempt') || crypto.randomUUID()
      sessionStorage.setItem('ecu-vote-attempt',attemptId)
      await submitSparkVotes({
        attemptId,
        votes:survey.categories.map(category => {
          const design=survey.designs[category.id]
          return {
          categoryId:category.id,
          designId:design.id,
          designName:design.name,
          designImageUrl:design.imageUrl,
          size:survey.sizes[category.id],
          }
        }),
        universityId:survey.universityId.trim(),
        fullName:survey.name.trim(),
        facultyId:survey.facultyId,
        facultyName:survey.faculty,
        mobileNumber:normalized(survey.mobile),
      })
      setSubmittedFirstName(survey.name.trim().split(/\s+/)[0])
      sessionStorage.removeItem('ecu-survey')
      sessionStorage.removeItem('ecu-vote-attempt')
      setSurvey(current=>({...current,universityId:'',name:'',facultyId:'',faculty:'',mobile:'',consent:false}))
      setStep(5)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to submit your vote.')
    } finally { setSubmitting(false) }
  }

  const reset = () => { sessionStorage.removeItem('ecu-vote-attempt'); setSurvey({categories:[],designs:{},sizes:{},universityId:'',name:'',facultyId:'',faculty:'',mobile:'',consent:false}); setSubmittedFirstName(''); setError(''); setStep(1) }
  const percent=(votes:number,total:number)=>total?Math.round(votes/total*100):0

  if(dataLoading)return <main className="login-page"><p>Loading the live ECU campaign...</p></main>
  if(dataError)return <main className="login-page"><section className="login-box"><p className="eyebrow">CAMPAIGN UNAVAILABLE</p><p className="error">{dataError}</p><p>Check Firebase configuration, Firestore data, and deployed security rules.</p></section></main>

  return <div className="survey-shell">
    {step>0&&step<5&&<header className="survey-header"><Logo/><nav className="steps-vector" aria-label="Voting progress">{surveySteps.map(([number,label],index)=><div key={number} className={`step-marker ${step===index+1?'current':''} ${step>index+1?'complete':''}`} aria-current={step===index+1?'step':undefined}>{step===index+1&&<motion.span className="step-marker-highlight" layoutId="active-step-segment" transition={{type:'spring',stiffness:320,damping:30}}/>}<strong>{number}</strong><span>{label}</span></div>)}</nav></header>}
    <AnimatePresence mode="wait">
      {step===0&&<motion.main key="welcome" className="welcome" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}>
        <div className="welcome-copy">
          <div className="welcome-topbar"><Logo/><span className="welcome-class-tag">ECU SENIOR CLASS <b>27</b></span></div>
          <div className="welcome-main">
            <p className="welcome-kicker"><i/> SENIOR CLASS, YOUR CALL <span>投票 / CLASS OF '27</span></p>
            <h1>{campaign?.campaignTitle||<>SENIOR YEAR.<br/><em>YOUR STYLE.</em></>}</h1>
            <p className="lead">{campaign?.campaignDescription||'Your final year deserves a fit that feels like you. Choose the apparel and designs your class will wear.'}</p>
            {campaign?.votingOpen?<><div className="welcome-action-row"><button className="primary" disabled={!availableCategories.length} onClick={()=>setStep(1)}>PICK YOUR SENIOR FIT <ArrowRight size={18}/></button><span className="welcome-time">01—04 <i/> FOUR QUICK PICKS</span></div>{!availableCategories.length&&<p className="welcome-alert">Senior apparel choices are being prepared. Check back soon.</p>}</>:<p className="welcome-alert">{campaign?'Voting is currently closed.':'The senior apparel campaign is being set up.'}</p>}
          </div>
          <div className="welcome-footnote"><span>ONE CLASS. YOUR LOOK.</span><span>MADE TO REMEMBER · 新纪元</span></div>
        </div>
        <div className="welcome-visual" aria-hidden="true">
          <div className="welcome-lattice"/>
          <div className="welcome-orbit"/>
          <div className="welcome-sun"/>
          <span className="welcome-side-note">ECU SENIORS / CLASS OF 2027</span>
          <div className="welcome-art-card">
            <div className="welcome-art-heading"><span>CLASS OF '27</span><b>SENIOR APPAREL</b></div>
            <div className={`welcome-garment ${featuredDesigns.length?'welcome-garment-collage':''}`}>
              {featuredDesigns.length
                ? featuredDesigns.map(({categoryName,design})=><figure className="welcome-sample-card" key={design.id}>
                  <img src={design.imageUrl} alt=""/>
                  <figcaption><small>{categoryName}</small><strong>{design.name.split('—').pop()?.trim()||design.name}</strong></figcaption>
                </figure>)
                : <svg viewBox="0 0 280 300" role="presentation"><path d="m93 38 29-20h36l29 20 56 34-28 52-27-14v157H92V110l-27 14-28-52z" fill="var(--red)" stroke="var(--charcoal)" strokeWidth="5" strokeLinejoin="round"/><path d="M122 19q18 33 36 0" fill="none" stroke="var(--charcoal)" strokeWidth="5"/><path d="M108 152h64v48h-64z" fill="var(--gold)" stroke="var(--charcoal)" strokeWidth="4"/><text x="140" y="183" fill="var(--charcoal)" fontSize="22" fontWeight="900" textAnchor="middle">ECU</text></svg>}
            </div>
            <div className="welcome-art-caption"><span>{availableCategories.length>1?'APPAREL LINEUP':featuredDesigns.length>1?'COLORWAYS PREVIEW':availableCategories[0]?.name||'SENIOR FITS'}</span><strong>MAKE IT YOURS.</strong></div>
          </div>
          <div className="welcome-seal"><span>SENIOR</span><strong>27</strong><small>ECU CLASS</small></div>
          <span className="welcome-spark">✳</span>
        </div>
      </motion.main>}
      {step===1&&<motion.main key="categories" className="step-page" initial={{opacity:0,x:30}} animate={{opacity:1,x:0}} exit={{opacity:0,x:-30}}>
        <SectionHead index="01" title="PICK YOUR PIECES." text="Choose as many apparel types as you like."/>
        <p className="selected-count">{survey.categories.length} selected <span>·</span> Vote in one, two, or all available categories.</p>
        {error&&<p className="error validation-message" role="alert">{error}</p>}
        {availableCategories.length?<div className="category-grid">{availableCategories.map(category=>{
          const designs=designsByCategory[category.id]||[]
          const selected=survey.categories.some(item=>item.id===category.id)
          return <button key={category.id} aria-pressed={selected} className={`category-card ${selected?'selected':''}`} onClick={()=>toggleCategory(category)}>
            <div className={`category-card-gallery category-card-gallery-${Math.min(designs.length,3)}`} aria-hidden="true">
              {designs.slice(0,3).map(design=><figure className="category-sample-card" key={design.id}>
                <img src={design.imageUrl} alt=""/>
                <figcaption>{design.name.split('—').pop()?.trim()||design.name}</figcaption>
              </figure>)}
            </div>
            <div className="card-overlay">
              <span>{category.name}</span>
              <small className="category-option-count">{designs.length} {designs.length===1?'OPTION':'OPTIONS'} TO EXPLORE</small>
              <p>{category.description}</p>
              <div className="select-dot">{selected&&<Check/>}</div>
            </div>
          </button>
        })}</div>:<p>No active apparel categories with designs are available right now.</p>}
      </motion.main>}
      {step===2&&<motion.main key="designs" className="step-page" initial={{opacity:0,x:30}} animate={{opacity:1,x:0}} exit={{opacity:0,x:-30}}>
        <SectionHead index="02" title="CHOOSE A DESIGN." text="Browse the designs for each apparel type. Preview an option, choose your favorite, then pick its size."/>
        {error&&<p className="error validation-message" role="alert">{error}</p>}
        {survey.categories.map((category,categoryIndex)=><section className="design-group" key={category.id}>
          <div className="design-group-heading">
            <small>APPAREL 0{categoryIndex+1}</small>
            <h2>{category.name}</h2>
            <p>Choose a design below. Use Preview to see it larger.</p>
          </div>
          <div className="design-grid">
            {(designsByCategory[category.id]||[]).map((d,i)=><article key={d.id} className={`design-card ${survey.designs[category.id]?.id===d.id?'selected':''}`}>
              <button className="preview" onClick={()=>setPreview(d)}><Eye size={16}/> Preview</button>
              <button className="design-image" aria-pressed={survey.designs[category.id]?.id===d.id} onClick={()=>selectDesign(category.id,d)}><img src={d.imageUrl} alt={d.name}/></button>
              <div className="design-meta"><div><small>DESIGN 0{i+1}</small><h3>{d.name}</h3><p>{d.description}</p></div><div className="select-dot">{survey.designs[category.id]?.id===d.id&&<Check/>}</div></div>
              {survey.designs[category.id]?.id===d.id&&<div className="design-size-selection">
                <p>CHOOSE A SIZE FOR <strong>{d.name}</strong></p>
                <div className="size-picker" role="group" aria-label={`${category.name} size`}>
                  {apparelSizes.map(size=><button type="button" key={size} aria-pressed={survey.sizes[category.id]===size} className={survey.sizes[category.id]===size?'active':''} onClick={()=>selectSize(category.id,size)}>{size}</button>)}
                </div>
              </div>}
            </article>)}
          </div>
        </section>)}
      </motion.main>}
      {step===3&&<motion.main key="info" className="step-page info-page" initial={{opacity:0,x:30}} animate={{opacity:1,x:0}} exit={{opacity:0,x:-30}}>
        <SectionHead index="03" title="MAKE YOUR VOTE COUNT." text="Just a few details before your choice is officially recorded."/>
        {error&&<p className="error validation-message" role="alert">{error}</p>}
        <div className="form-layout"><form onSubmit={e=>{e.preventDefault();continueToReview()}}><label>Full Name <b>*</b><input value={survey.name} onChange={e=>setSurvey(s=>({...s,name:e.target.value}))} placeholder="Enter your full name" required/></label><label>University ID Number <b>*</b><input value={survey.universityId} onChange={e=>setSurvey(s=>({...s,universityId:e.target.value}))} placeholder="Enter your ECU student ID" maxLength={40} required/></label><label>Faculty <b>*</b><select value={survey.facultyId} onChange={e=>{const faculty=facultyOptions.find(item=>item.id===e.target.value);setSurvey(s=>({...s,facultyId:e.target.value,faculty:faculty?.name||''}))}} required><option value="">Select your faculty</option>{facultyOptions.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label><label>Mobile Number <b>*</b><input inputMode="tel" value={survey.mobile} onChange={e=>setSurvey(s=>({...s,mobile:e.target.value}))} placeholder="01XXXXXXXXX" required/><small>{survey.mobile&&!validPhone?'Enter a valid Egyptian mobile number':''}</small></label></form><aside className="summary"><span>YOUR PICKS · {survey.categories.length}</span>{survey.categories.map(category=><div className="summary-pick" key={category.id}><img src={survey.designs[category.id]?.imageUrl||category.imageUrl} alt=""/><p><small>{category.name} · SIZE {survey.sizes[category.id]||'—'}</small><strong>{survey.designs[category.id]?.name||'Choose a design'}</strong></p></div>)}</aside></div>
      </motion.main>}
      {step===4&&<motion.main key="review" className="step-page review-page" initial={{opacity:0,x:30}} animate={{opacity:1,x:0}} exit={{opacity:0,x:-30}}>
        <SectionHead index="04" title="CONFIRM YOUR VOTES." text="Review your picks. Each selected apparel type counts as one vote."/>
        <div className="review-card"><div className="review-selections">{survey.categories.map(category=><div className="review-pick" key={category.id}><img src={survey.designs[category.id]?.imageUrl} alt=""/><div><small>{category.name} · SIZE {survey.sizes[category.id]}</small><strong>{survey.designs[category.id]?.name}</strong></div></div>)}</div><dl><dt>Full name</dt><dd>{survey.name}</dd><dt>University ID</dt><dd>{survey.universityId}</dd><dt>Faculty</dt><dd>{survey.faculty}</dd><dt>Mobile number</dt><dd>{maskPhone(survey.mobile)}</dd></dl></div><label className="consent"><input type="checkbox" checked={survey.consent} onChange={e=>setSurvey(s=>({...s,consent:e.target.checked}))}/><span>I confirm that the information is correct and agree to the collection of my information for this voting initiative.</span></label>{error&&<p className="error validation-message" role="alert">{error}</p>}
      </motion.main>}
      {step===5&&<motion.main key="results" className="results-page" initial={{opacity:0}} animate={{opacity:1}}>
        <div className="results-head"><Logo/><p className="eyebrow">VOTE CONFIRMED</p><h1>THANK YOU, <em>{submittedFirstName}</em>!</h1><p>Your vote has been recorded. We'll update you soon.</p></div>
        <div className="result-summary"><div><small>APPAREL TYPES VOTED</small><strong>{survey.categories.length}</strong></div><div><small>YOUR DESIGN PICKS</small><strong>{survey.categories.length}</strong></div></div>
        {campaign?.resultsEnabled?survey.categories.map(category=>{const total=liveCounts[category.id]?.total||0;return <section className="result-category" key={category.id}><div className="result-category-heading"><h2>{category.name}</h2><span>{total} category votes</span></div><div className="result-grid">{(designsByCategory[category.id]||[]).map(d=>{const vote=liveCounts[category.id]?.designs[d.id]||0;const pct=percent(vote,total);return <div className="result-card" key={d.id}><img src={d.imageUrl} alt={d.name}/><div><h3>{d.name}</h3><strong>{pct}%</strong><div className="bar"><i style={{width:`${pct}%`}}/></div><small>{vote} votes</small></div></div>})}</div></section>}) : <p className="results-unavailable">Live results will be published by the campaign administrators.</p>}
        <div className="results-actions"><button className="secondary" onClick={()=>window.location.href='https://ecu.edu.eg'}>BACK TO ECU</button><button className="primary" onClick={reset}>VOTE AGAIN <ArrowRight size={18}/></button></div>
      </motion.main>}
    </AnimatePresence>
    {step>0&&step<5&&<footer className="step-footer">{step>1?<button className="back" onClick={()=>{setError('');setStep(s=>s-1)}}><ArrowLeft size={18}/> BACK</button>:<span/>}{step===1&&<button className="primary" onClick={continueToDesigns}>CONTINUE <ArrowRight size={18}/></button>}{step===2&&<button className="primary" onClick={continueToDetails}>CONTINUE <ArrowRight size={18}/></button>}{step===3&&<button className="primary" onClick={continueToReview}>CONTINUE <ArrowRight size={18}/></button>}{step===4&&<button className="primary" disabled={submitting} onClick={submit}>{submitting?'SUBMITTING...':'SUBMIT MY VOTES'} <CheckCircle2 size={18}/></button>}</footer>}
    {preview&&<div className="modal" onClick={()=>setPreview(null)}><button className="modal-close" onClick={()=>setPreview(null)}><X/></button><img src={preview.imageUrl} alt={preview.name}/></div>}
  </div>
}

function SectionHead({index,title,text}:{index:string,title:string,text:string}){return <div className="section-head"><small>STEP {index}</small><div><h1>{title}</h1><p>{text}</p></div></div>}

function AdminLogin() {
  const nav=useNavigate(); const [email,setEmail]=useState(''); const [password,setPassword]=useState(''); const [error,setError]=useState('')
  const login=async(e:React.FormEvent)=>{e.preventDefault();if(!auth){setError('Firebase is not configured. Add the project settings to .env.local first.');return}try{await signInWithEmailAndPassword(auth,email,password);nav('/admin/dashboard')}catch(e:any){setError(e?.code==='auth/invalid-credential'||e?.code==='auth/user-not-found'||e?.code==='auth/wrong-password'?'Email or password is incorrect.':e?.code==='auth/too-many-requests'?'Too many attempts. Wait a little and try again.':'Unable to sign in. Check that Email/Password sign-in is enabled for this Firebase project.')}}
  return <main className="login-page"><section><Logo/><div className="login-box"><p className="eyebrow">ADMINISTRATION</p><h1>Welcome back.</h1><p>Sign in to manage the ECU campaign.</p><form onSubmit={login}><label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>Password<div className="password"><input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/><LockKeyhole/></div></label>{error&&<p className="error">{error}</p>}<button className="primary">SIGN IN <ArrowRight size={18}/></button></form></div></section></main>
}

function AdminLayout({children,title}:{children:React.ReactNode,title:string}) {
  const nav=useNavigate(); const [open,setOpen]=useState(false)
  useEffect(()=>{
    if(!open)return
    const closeOnEscape=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false)}
    window.addEventListener('keydown',closeOnEscape)
    return ()=>window.removeEventListener('keydown',closeOnEscape)
  },[open])
  const links=[['dashboard','Overview',LayoutDashboard],['analytics','Analytics',Vote],['submissions','Submissions',Users],['designs','Designs',Shirt],['categories','Categories',Menu],['faculties','Faculties',Users],['settings','Settings',Settings]] as const
  return <div className="admin-shell">
    {open&&<button type="button" className="admin-menu-backdrop" aria-label="Close navigation menu" onClick={()=>setOpen(false)}/>}
    <aside id="admin-navigation" className={open?'open':''} aria-label="Admin navigation">
      <Logo light/>
      <button type="button" className="admin-menu-close" aria-label="Close navigation menu" onClick={()=>setOpen(false)}><X/></button>
      <nav>{links.map(([p,label,Icon])=><button type="button" key={p} onClick={()=>{setOpen(false);nav(`/admin/${p}`)}} className={location.pathname.includes(p)?'active':''}><Icon size={18}/>{label}</button>)}</nav>
      <button className="logout" onClick={async()=>{if(auth) await signOut(auth);nav('/admin/login')}}>SIGN OUT</button>
    </aside>
    <main><header><button type="button" className="menu" aria-label={open?'Close navigation menu':'Open navigation menu'} aria-expanded={open} aria-controls="admin-navigation" onClick={()=>setOpen(!open)}>{open?<X/>:<Menu/>}</button><div><small>ECU APPAREL CAMPAIGN</small><h1>{title}</h1></div><div className="status"><i/> Voting open</div></header><div className="admin-content">{children}</div></main>
  </div>
}

function Dashboard({analytics=false}:{analytics?:boolean}) {
  const [categories,setCategories]=useState<Category[]>([])
  const [counts,setCounts]=useState<PublicVoteCounts>({})
  const [submissions,setSubmissions]=useState<Submission[]>([])
  const [error,setError]=useState('')
  useEffect(()=>{
    const fail=(e:Error)=>setError(e.message)
    const stops=[
      watchAdminCollection('categories',items=>setCategories(items as Category[]),fail),
      watchPublicVoteCounts(setCounts,fail),
      watchSubmissions(setSubmissions,fail),
    ]
    return ()=>stops.forEach(stop=>stop())
  },[])
  const chart=categories.map(category=>({name:category.name,value:counts[category.id]?.total||0}))
  const totalVotes=chart.reduce((sum,item)=>sum+item.value,0)
  const popular=categories.reduce<Category|null>((best,item)=>(counts[item.id]?.total||0)>(best?counts[best.id]?.total||0:0)?item:best,null)
  const popularDesign=categories.flatMap(category=>Object.entries(counts[category.id]?.designs||{}).map(([id,votes])=>({name:id,votes}))).sort((a,b)=>b.votes-a.votes)[0]
  const statCards=[[String(submissions.length),'Total submissions',Users],[String(totalVotes),'Public votes',Vote],[String(categories.length),'Apparel categories',Shirt],[campaignStatusLabel(counts),'Status',Settings]] as const
  const icons=[Users,Vote,Shirt,Settings]
  return <>{error&&<p className="error">{error}</p>}<div className="stats-grid">{statCards.map(([value,label],i)=>{const Icon=icons[i];return <div className="stat-card" key={label}><div><small>{label}</small><strong>{value}</strong></div><Icon/></div>})}</div><div className="chart-grid"><div className="panel"><h2>Category distribution</h2>{chart.length?<ResponsiveContainer width="100%" height={280}><BarChart data={chart}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="name"/><YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="value" fill="#BE1115" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer>:<p>No categories in Firestore yet.</p>}</div>{analytics?<div className="panel"><h2>Vote distribution</h2><ResponsiveContainer width="100%" height={280}><PieChart><Pie data={chart} dataKey="value" innerRadius={55} outerRadius={95} paddingAngle={3}>{chart.map((_,i)=><Cell key={i} fill={['#BE1115','#333333','#D89F5F'][i%3]}/>)}</Pie><Tooltip/></PieChart></ResponsiveContainer></div>:<div className="panel highlights"><h2>Campaign highlights</h2><div><small>MOST POPULAR CATEGORY</small><strong>{popular?.name||'No votes yet'}</strong></div><div><small>MOST POPULAR DESIGN</small><strong>{popularDesign?.name||'No votes yet'}</strong></div><div><small>STATUS</small><strong className="green">{totalVotes?'LIVE':'WAITING FOR VOTES'}</strong></div></div>}</div>{analytics&&<div className="panel"><h2>Voting activity</h2><p>{totalVotes} public votes recorded across {categories.length} categories.</p></div>}</>
}

function campaignStatusLabel(counts:PublicVoteCounts) {
  return Object.values(counts).some(category=>category.total>0)?'Live':'No votes'
}

function Submissions(){
  const [search,setSearch]=useState('')
  const [rows,setRows]=useState<Submission[]>([])
  const [error,setError]=useState('')
  const [deletingId,setDeletingId]=useState('')
  useEffect(()=>watchSubmissions(setRows,e=>setError(e.message)),[])
  const filtered=rows.filter(row=>[row.submissionId,row.fullName,row.mobileNumber,row.facultyName,row.apparelType,row.designName].join(' ').toLowerCase().includes(search.toLowerCase()))
  const download=()=>{const cols=['Submission ID','Full Name','University ID','Faculty','Mobile','Category','Design','Size','Date'];const quote=(value:string)=>`"${value.replace(/"/g,'""')}"`;const csv=[cols,...filtered.map(row=>[row.submissionId,row.fullName,row.universityId,row.facultyName,row.mobileNumber,row.apparelType,row.designName,row.size,toDate(row.createdAt)?.toISOString()||''])].map(row=>row.map(quote).join(',')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='ecu-submissions.csv';a.click();URL.revokeObjectURL(a.href)}
  const removeSubmission=async(row:Submission)=>{
    if(!window.confirm(`Delete submission ${row.submissionId} for ${row.fullName}? This will also remove its public vote.`))return
    try {
      setError('')
      setDeletingId(row.id)
      await deleteSubmission(row.id)
    } catch(e) {
      setError(e instanceof Error?e.message:'Unable to delete submission.')
    } finally {
      setDeletingId('')
    }
  }
  return <div className="panel table-panel">{error&&<p className="error">{error}</p>}<div className="table-tools"><div className="search"><Search/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name or mobile"/></div><button className="secondary" onClick={download}><Download/> EXPORT CSV</button></div><div className="table-wrap"><table><thead><tr>{['SUBMISSION','NAME','UNIVERSITY ID','FACULTY','MOBILE','CATEGORY','DESIGN','SIZE','DATE','ACTION'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{filtered.map(row=><tr key={row.id}><td>{row.submissionId}</td><td>{row.fullName}</td><td>{row.universityId}</td><td>{row.facultyName}</td><td>{row.mobileNumber}</td><td>{row.apparelType}</td><td>{row.designName}</td><td>{row.size}</td><td>{toDate(row.createdAt)?.toLocaleDateString()||'—'}</td><td><button className="icon-btn delete-btn" type="button" disabled={deletingId===row.id} title={`Delete ${row.submissionId}`} aria-label={`Delete ${row.fullName}`} onClick={()=>removeSubmission(row)}><Trash2 size={16}/></button></td></tr>)}</tbody></table></div></div>
}

function Management({kind}:{kind:'designs'|'categories'|'faculties'|'settings'}){
  type Item={id:string;name:string;categoryId?:string;description?:string;imageUrl?:string;isActive:boolean;displayOrder:number}
  const [items,setItems]=useState<Item[]>([])
  const [categoryOptions,setCategoryOptions]=useState<Array<{id:string;name:string;isActive:boolean}>>([])
  const [categoriesLoaded,setCategoriesLoaded]=useState(false)
  const [settings,setSettings]=useState<CampaignSettings>({votingOpen:false,resultsEnabled:false,campaignTitle:'',campaignDescription:''})
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [saving,setSaving]=useState(false)
  const collectionKind=kind==='settings'?'categories':kind
  useEffect(()=>{
    const fail=(e:Error)=>setError(e.message)
    if(kind==='settings')return watchCampaignSettings(value=>{if(value)setSettings(value)},fail)
    const stops=[watchAdminCollection(collectionKind,value=>setItems(value.map(item=>({
      id:item.id,
      name:String(item.name||''),
      categoryId:typeof item.categoryId==='string'?item.categoryId:undefined,
      description:typeof item.description==='string'?item.description:'',
      imageUrl:typeof item.imageUrl==='string'?item.imageUrl:'',
      isActive:item.isActive===true,
      displayOrder:Number(item.displayOrder||0),
    }))),fail)]
    if(kind==='designs')stops.push(watchAdminCollection('categories',value=>{setCategoryOptions(value.map(item=>({id:item.id,name:String(item.name||item.id),isActive:item.isActive===true})));setCategoriesLoaded(true)},fail))
    return ()=>stops.forEach(stop=>stop())
  },[collectionKind,kind])
  const addItem=async()=>{
    const name=window.prompt(`Name for the new ${kind.slice(0,-1)}:`)?.trim()
    if(!name)return
    try {
      setSaving(true);setError('')
      const base={name,description:'',imageUrl:'',isActive:true,displayOrder:items.length}
      await createDocument(collectionKind,kind==='designs'?{...base,categoryId:categoryOptions[0]?.id||''}:base)
    } catch(e) {setError(e instanceof Error?e.message:'Unable to create item.')}
    finally {setSaving(false)}
  }
  type Colorway={id:string;name:string;description:string;imageUrl:string;displayOrder:number}
  const importColorways=async(categoryName:string,categoryMatcher:RegExp,colorways:Colorway[],successMessage:string)=>{
    if(!categoriesLoaded){setError('Wait for the category list to finish loading, then try again.');return}
    try {
      setSaving(true);setError('');setNotice('')
      const existingCategory=categoryOptions.find(item=>categoryMatcher.test(item.name))
      let categoryId=existingCategory?.id
      if(!categoryId){
        const category=await createDocument('categories',{
          name:categoryName,
          description:`ECU Class of 2027 ${categoryName.toLowerCase()}.`,
          imageUrl:colorways[0].imageUrl,
          isActive:true,
          displayOrder:categoryOptions.length+1,
        })
        categoryId=category.id
      } else if(existingCategory&&!existingCategory.isActive){
        await patchDocument('categories',categoryId,{isActive:true})
      }
      await Promise.all(colorways.map(colorway=>saveDocument('designs',colorway.id,{
        ...colorway,
        categoryId,
        isActive:true,
      })))
      setNotice(successMessage)
    } catch(e) {setError(e instanceof Error?e.message:`Unable to add ${categoryName.toLowerCase()}.`)}
    finally {setSaving(false)}
  }
  const importSeniorHoodies=()=>importColorways('Senior Hoodies',/hoodie/i,[
    {id:'senior-hoodie-black',name:'Senior Hoodie — Black',description:'ECU Class of 2027 senior hoodie in black.',imageUrl:'/assets/hoodies/black-hoodie-senior.png',displayOrder:1},
    {id:'senior-hoodie-burgundy',name:'Senior Hoodie — Burgundy',description:'ECU Class of 2027 senior hoodie in burgundy.',imageUrl:'/assets/hoodies/burgundy-hoodie-seniors.png',displayOrder:2},
    {id:'senior-hoodie-white',name:'Senior Hoodie — White',description:'ECU Class of 2027 senior hoodie in white.',imageUrl:'/assets/hoodies/white-hoodie-seniors.png',displayOrder:3},
  ],'Added the black, burgundy, and white Class of 2027 hoodies to the live catalog.')
  const importSeniorVarsityJackets=()=>importColorways('Varsity Jackets',/varsity/i,[
    {id:'senior-varsity-black',name:'Senior Varsity Jacket — Black',description:'ECU Class of 2027 varsity jacket in black.',imageUrl:'/assets/varsity/varsity-black-seniors.png',displayOrder:1},
    {id:'senior-varsity-burgundy',name:'Senior Varsity Jacket — Burgundy',description:'ECU Class of 2027 varsity jacket in burgundy.',imageUrl:'/assets/varsity/varsity-burgundy-seniors.png',displayOrder:2},
    {id:'senior-varsity-white',name:'Senior Varsity Jacket — White',description:'ECU Class of 2027 varsity jacket in white.',imageUrl:'/assets/varsity/varsity-white-seniors.png',displayOrder:3},
  ],'Added the black, burgundy, and white Class of 2027 varsity jackets to the live catalog.')
  const importSeniorShirts=()=>importColorways('Senior Shirts',/shirt/i,[
    {id:'senior-shirt-black',name:'Senior Shirt — Black',description:'ECU Class of 2027 senior shirt in black.',imageUrl:'/assets/shirts/shirt-black-seniors.png',displayOrder:1},
    {id:'senior-shirt-burgundy',name:'Senior Shirt — Burgundy',description:'ECU Class of 2027 senior shirt in burgundy.',imageUrl:'/assets/shirts/shirt-burgundy-seniors.png',displayOrder:2},
    {id:'senior-shirt-white',name:'Senior Shirt — White',description:'ECU Class of 2027 senior shirt in white.',imageUrl:'/assets/shirts/shirt-white-seniors.png',displayOrder:3},
  ],'Added the black, burgundy, and white Class of 2027 shirts to the live catalog.')
  const toggleItem=async(item:Item)=>{
    try {setError('');setNotice('');await patchDocument(collectionKind,item.id,{isActive:!item.isActive})}
    catch(e) {setError(e instanceof Error?e.message:'Unable to update item.')}
  }
  const uploadImage=async(item:Item,file:File)=>{
    try {
      setError('');setNotice('')
      const imageUrl=await uploadCampaignImage(file,`${collectionKind}/${item.id}/${Date.now()}-${file.name}`)
      await patchDocument(collectionKind,item.id,{imageUrl})
    } catch(e) {setError(e instanceof Error?e.message:'Unable to upload image.')}
  }
  const updateSettings=(change:Partial<CampaignSettings>)=>setSettings(current=>({...current,...change}))
  const saveSettings=async()=>{
    try {setSaving(true);setError('');await saveCampaignSettings(settings)}
    catch(e) {setError(e instanceof Error?e.message:'Unable to save settings.')}
    finally {setSaving(false)}
  }
  if(kind==='settings')return <div className="settings-grid">{error&&<p className="error">{error}</p>}<div className="panel"><h2>Voting controls</h2><label className="toggle-row"><span><strong>Voting open</strong><small>Allow students to submit votes</small></span><input type="checkbox" checked={settings.votingOpen} onChange={event=>updateSettings({votingOpen:event.target.checked})}/></label><label className="toggle-row"><span><strong>Public results</strong><small>Show live vote counts and percentages</small></span><input type="checkbox" checked={settings.resultsEnabled} onChange={event=>updateSettings({resultsEnabled:event.target.checked})}/></label></div><div className="panel"><h2>Campaign content</h2><label>Headline<input value={settings.campaignTitle} onChange={event=>updateSettings({campaignTitle:event.target.value})}/></label><label>Description<textarea value={settings.campaignDescription} onChange={event=>updateSettings({campaignDescription:event.target.value})}/></label><button className="primary" disabled={saving} onClick={saveSettings}>{saving?'SAVING...':'SAVE SETTINGS'}</button></div></div>
  return <div className={`panel ${kind==='designs'?'design-management-panel':''}`}>
    {error&&<p className="error">{error}</p>}
    {notice&&<p className="notice">{notice}</p>}
    <div className={`table-tools ${kind==='designs'?'design-management-tools':''}`}>
      <h2>{kind[0].toUpperCase()+kind.slice(1)} management</h2>
      <div className="manage-actions">
        {kind==='designs'&&<button className="secondary" disabled={saving||!categoriesLoaded} onClick={importSeniorHoodies}>{saving?'IMPORTING...':'ADD CLASS OF 2027 HOODIES'}</button>}
        {kind==='designs'&&<button className="secondary" disabled={saving||!categoriesLoaded} onClick={importSeniorVarsityJackets}>{saving?'IMPORTING...':'ADD CLASS OF 2027 VARSITY JACKETS'}</button>}
        {kind==='designs'&&<button className="secondary" disabled={saving||!categoriesLoaded} onClick={importSeniorShirts}>{saving?'IMPORTING...':'ADD CLASS OF 2027 SHIRTS'}</button>}
        <button className="primary" disabled={saving} onClick={addItem}>+ ADD {kind==='designs'?'DESIGN':kind==='categories'?'CATEGORY':'FACULTY'}</button>
      </div>
    </div>
    <div className={`manage-grid ${kind==='designs'?'design-management-grid':''}`}>
      {items.map(item=><div className={`manage-card ${kind==='designs'?'design-management-card':''}`} key={item.id}>
        {item.imageUrl&&<img src={item.imageUrl} alt={item.name}/>}
        <div>
          <strong>{item.name}</strong>
          <small>{item.categoryId?`Category: ${categoryOptions.find(option=>option.id===item.categoryId)?.name||item.categoryId}`:'ECU catalog item'}</small>
          <label className="image-upload">Upload image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>{const file=event.target.files?.[0];if(file)void uploadImage(item,file)}}/></label>
        </div>
        <label className="switch"><input type="checkbox" checked={item.isActive} onChange={()=>void toggleItem(item)}/><span/></label>
      </div>)}
    </div>
    {!items.length&&!error&&<p>No {kind} have been added to Firestore yet.</p>}
  </div>
}

function AdminGuard({children}:{children:React.ReactNode}) {
  const [state,setState]=useState<'checking'|'allowed'|'signed-in-not-admin'|'signed-out'|'error'>('checking')
  const [message,setMessage]=useState('')
  useEffect(()=>{
    if(!firebaseConfigured || !auth){setState('signed-out');return}
    return onAuthStateChanged(auth,async user=>{
      if(!user){setState('signed-out');return}
      try {
        setState(isAdminEmail(user.email)?'allowed':'signed-in-not-admin')
      } catch {
        setMessage('We could not verify your sign-in status. Please sign out and try again.')
        setState('error')
      }
    },()=>{
      setMessage('Could not check your Firebase sign-in status.')
      setState('error')
    })
  },[])
  if(state==='checking') return <main className="login-page"><p>Checking administrator access...</p></main>
  if(state==='signed-out') return <Navigate to="/admin/login" replace/>
  if(state==='signed-in-not-admin'||state==='error') return <main className="login-page"><section><Logo/><div className="login-box"><p className="eyebrow">ADMIN ACCESS</p><h1>{state==='signed-in-not-admin'?'You’re signed in.':'Access check failed.'}</h1><p>{state==='signed-in-not-admin'?'This account is not on the administrator allowlist for this ECU project. Sign in with an authorized account or contact the project owner.':message}</p><button className="secondary" onClick={async()=>{if(auth) await signOut(auth);window.location.assign('/admin/login')}}>SIGN OUT</button></div></section></main>
  return <>{children}</>
}

export default function App(){
  const guarded=(page:React.ReactNode)=><AdminGuard>{page}</AdminGuard>
  return <BrowserRouter><Routes><Route path="/" element={<Survey/>}/><Route path="/admin/login" element={<AdminLogin/>}/><Route path="/admin/dashboard" element={guarded(<AdminLayout title="Overview"><Dashboard/></AdminLayout>)}/><Route path="/admin/analytics" element={guarded(<AdminLayout title="Analytics"><Dashboard analytics/></AdminLayout>)}/><Route path="/admin/submissions" element={guarded(<AdminLayout title="Submissions"><Submissions/></AdminLayout>)}/><Route path="/admin/designs" element={guarded(<AdminLayout title="Design management"><Management kind="designs"/></AdminLayout>)}/><Route path="/admin/categories" element={guarded(<AdminLayout title="Category management"><Management kind="categories"/></AdminLayout>)}/><Route path="/admin/faculties" element={guarded(<AdminLayout title="Faculty management"><Management kind="faculties"/></AdminLayout>)}/><Route path="/admin/settings" element={guarded(<AdminLayout title="Campaign settings"><Management kind="settings"/></AdminLayout>)}/><Route path="*" element={<Navigate to="/" replace/>}/></Routes></BrowserRouter>
}
