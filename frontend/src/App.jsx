import { useEffect, useState } from "react";
import { LayoutDashboard, Users, GraduationCap, Wallet, ClipboardCheck, CalendarDays, Library, BarChart3, Bell, Search, Menu, ChevronDown, ArrowUpRight, CircleAlert, School, Settings, ShieldCheck, UserRound, FileText } from "lucide-react";

const nav = [
  ["Overview",LayoutDashboard,"MAIN"],["Students",Users],["Academics",GraduationCap],["Attendance",ClipboardCheck],["Finance",Wallet],
  ["Teachers & Staff",UserRound,"SCHOOL"],["Timetable",CalendarDays],["Learning Resources",Library],["Reports",BarChart3],["Administration",Settings]
];
const stats = [
  ["Enrolled learners","—","Connect learner records",Users,"blue"],
  ["Teaching staff","—","Staff register not configured",GraduationCap,"green"],
  ["Attendance today","—","Awaiting today's register",ClipboardCheck,"gold"],
  ["Fee collections","—","No live finance data connected",Wallet,"violet"]
];
const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

function SignIn({ onSignedIn }) {
 const [email,setEmail]=useState(""); const [password,setPassword]=useState("");
 const [busy,setBusy]=useState(false); const [error,setError]=useState("");
 async function submit(e){
  e.preventDefault(); setBusy(true); setError("");
  try {
   const response=await fetch(`${API_BASE}/api/auth/login`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})});
   const data=await response.json();
   if(!response.ok) throw new Error(data.error||"Unable to sign in");
   sessionStorage.setItem("ndere_session",data.token); onSignedIn(data);
  } catch(err){setError(err.message==="Failed to fetch"?"Could not reach the school server. Please try again shortly.":err.message);}
  finally{setBusy(false);}
 }
 return <div className="auth-screen"><form className="auth-card" onSubmit={submit}>
  <div className="auth-brand"><div className="brand-mark"><School size={25}/></div><div><strong>NDERE</strong><span>COMPREHENSIVE SCHOOL</span></div></div>
  <p className="eyebrow">SECURE SCHOOL WORKSPACE</p><h1>Welcome back</h1><p className="auth-muted">Sign in with your authorised school account.</p>
  <label>Email address</label><input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@school.org"/>
  <label>Password</label><input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password"/>
  {error&&<div className="auth-error" role="alert">{error}</div>}
  <button className="auth-submit" disabled={busy}>{busy?"Signing in…":"Sign in securely"}</button>
  <p className="auth-foot"><ShieldCheck size={15}/> Access is restricted to authorised school users.</p>
 </form></div>;
}


function StudentsPage({token}) {
 const [students,setStudents]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[search,setSearch]=useState(""),[showForm,setShowForm]=useState(false),[saving,setSaving]=useState(false),[notice,setNotice]=useState("");
 const [form,setForm]=useState({admissionNumber:"",firstName:"",middleName:"",lastName:"",dateOfBirth:"",gender:"",guardianFirstName:"",guardianLastName:"",guardianPhone:"",relationship:"Parent"});
 async function load(){
  setLoading(true);setError("");
  try{const r=await fetch(`${API_BASE}/api/students?search=${encodeURIComponent(search)}`,{headers:{Authorization:`Bearer ${token}`}});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not load learners");setStudents(d.students||[]);}
  catch(e){setError(e.message);}finally{setLoading(false);}
 }
 useEffect(()=>{load();},[]);
 async function save(e){
  e.preventDefault();setSaving(true);setError("");setNotice("");
  const payload={admissionNumber:form.admissionNumber,firstName:form.firstName,middleName:form.middleName||undefined,lastName:form.lastName,dateOfBirth:form.dateOfBirth||undefined,gender:form.gender||undefined};
  if(form.guardianFirstName||form.guardianLastName||form.guardianPhone)payload.guardian={firstName:form.guardianFirstName,lastName:form.guardianLastName,phone:form.guardianPhone,relationship:form.relationship};
  try{const r=await fetch(`${API_BASE}/api/students`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify(payload)});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not register learner");setNotice("Learner registered successfully.");setForm({admissionNumber:"",firstName:"",middleName:"",lastName:"",dateOfBirth:"",gender:"",guardianFirstName:"",guardianLastName:"",guardianPhone:"",relationship:"Parent"});setShowForm(false);await load();}
  catch(e){setError(e.message);}finally{setSaving(false);}
 }
 return <div className="module-page">
  <div className="module-title-row"><div><p className="eyebrow">LEARNER MANAGEMENT</p><h1>Students & admissions</h1><p className="muted">Maintain the official learner register for this school.</p></div><button className="primary-action" onClick={()=>setShowForm(!showForm)}><Users size={16}/>{showForm?"Close form":"Register learner"}</button></div>
  {notice&&<div className="module-success">{notice}</div>}{error&&<div className="module-error">{error}</div>}
  {showForm&&<form className="module-form" onSubmit={save}><div className="panel-heading"><div><h2>New learner admission</h2><p>Only collect information required for school administration.</p></div></div>
   <div className="form-grid"><label>Admission number *<input required maxLength="40" value={form.admissionNumber} onChange={e=>setForm({...form,admissionNumber:e.target.value})}/></label><label>First name *<input required value={form.firstName} onChange={e=>setForm({...form,firstName:e.target.value})}/></label><label>Middle name<input value={form.middleName} onChange={e=>setForm({...form,middleName:e.target.value})}/></label><label>Last name *<input required value={form.lastName} onChange={e=>setForm({...form,lastName:e.target.value})}/></label><label>Date of birth<input type="date" value={form.dateOfBirth} onChange={e=>setForm({...form,dateOfBirth:e.target.value})}/></label><label>Gender<select value={form.gender} onChange={e=>setForm({...form,gender:e.target.value})}><option value="">Not specified</option><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option></select></label></div>
   <div className="form-subheading">Parent / guardian (optional)</div><div className="form-grid"><label>First name<input value={form.guardianFirstName} onChange={e=>setForm({...form,guardianFirstName:e.target.value})}/></label><label>Last name<input value={form.guardianLastName} onChange={e=>setForm({...form,guardianLastName:e.target.value})}/></label><label>Phone number<input type="tel" value={form.guardianPhone} onChange={e=>setForm({...form,guardianPhone:e.target.value})}/></label><label>Relationship<input value={form.relationship} onChange={e=>setForm({...form,relationship:e.target.value})}/></label></div>
   <div className="form-actions"><button type="button" className="secondary-action" onClick={()=>setShowForm(false)}>Cancel</button><button className="primary-action" disabled={saving}>{saving?"Saving…":"Save learner record"}</button></div>
  </form>}
  <section className="panel learners-panel"><div className="learners-toolbar"><div><h2>Registered learners</h2><p>{students.length} learner records shown</p></div><div className="learner-search"><Search size={16}/><input placeholder="Search name or admission no." value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>e.key==="Enter"&&load()}/><button onClick={load}>Search</button></div></div>
   {loading?<p className="empty-state">Loading learner records…</p>:students.length===0?<p className="empty-state">No learner records found. Register the first learner when authorised to do so.</p>:<div className="table-scroll"><table className="learner-table"><thead><tr><th>Admission no.</th><th>Learner</th><th>Class</th><th>Parent / guardian</th><th>Status</th></tr></thead><tbody>{students.map(s=><tr key={s.id}><td>{s.admissionNumber}</td><td><strong>{s.firstName} {s.middleName||""} {s.lastName}</strong></td><td>{s.enrollments?.[0]?.classStream? `${s.enrollments[0].classStream.grade.name} · ${s.enrollments[0].classStream.name}`:"Not assigned"}</td><td>{s.guardians?.[0]?.guardian? `${s.guardians[0].guardian.firstName} ${s.guardians[0].guardian.lastName}`:"—"}</td><td><span className="status-pill">{s.isActive?"Active":"Inactive"}</span></td></tr>)}</tbody></table></div>}
  </section>
 </div>;
}


function AcademicsPage({token}) {
 const [grades,setGrades]=useState([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[gradeLevel,setGradeLevel]=useState("1"),[streamName,setStreamName]=useState("A");
 async function load(){setLoading(true);try{const r=await fetch(`${API_BASE}/api/academics/grades`,{headers:{Authorization:`Bearer ${token}`}});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not load grades");setGrades(d.grades||[]);}catch(e){setError(e.message);}finally{setLoading(false);}}
 useEffect(()=>{load();},[]);
 async function initialize(){setBusy(true);setError("");setNotice("");try{const r=await fetch(`${API_BASE}/api/academics/initialize-grades`,{method:"POST",headers:{Authorization:`Bearer ${token}`}});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not initialise grades");setNotice(d.message);setGrades(d.grades||[]);}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function addStream(e){e.preventDefault();setBusy(true);setError("");setNotice("");try{const r=await fetch(`${API_BASE}/api/academics/streams`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({gradeLevel:Number(gradeLevel),name:streamName})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not add stream");setNotice(`${d.stream.grade} · ${d.stream.name} added.`);await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <div className="module-page"><div className="module-title-row"><div><p className="eyebrow">CBC ACADEMIC STRUCTURE</p><h1>Grades & class streams</h1><p className="muted">Set up the school's Grades 1–9 and actual class streams.</p></div><button className="primary-action" onClick={initialize} disabled={busy}><GraduationCap size={16}/>{busy?"Working…":"Prepare Grades 1–9"}</button></div>
 {notice&&<div className="module-success">{notice}</div>}{error&&<div className="module-error">{error}</div>}
 <section className="panel"><div className="panel-heading"><div><h2>Grade structure</h2><p>Grade records are created once and can be safely refreshed.</p></div><span className="progress-label">{grades.length} of 9 grades</span></div>
 {loading?<p className="empty-state">Loading grade structure…</p>:<div className="grade-grid">{Array.from({length:9},(_,i)=>grades.find(g=>g.level===i+1)).map((g,i)=><div className="grade-card" key={i}><span>GRADE</span><strong>{i+1}</strong><small>{g?`${g._count?.streams||0} streams configured`:"Not created yet"}</small></div>)}</div>}
 </section>
 <form className="module-form" onSubmit={addStream}><div className="panel-heading"><div><h2>Add a class stream</h2><p>Use the school's real stream naming, for example A, B or North.</p></div></div><div className="stream-form-row"><label>Grade<select value={gradeLevel} onChange={e=>setGradeLevel(e.target.value)}>{Array.from({length:9},(_,i)=><option key={i+1} value={i+1}>Grade {i+1}</option>)}</select></label><label>Stream name<input required maxLength="30" value={streamName} onChange={e=>setStreamName(e.target.value)}/></label><button className="primary-action" disabled={busy}>Add stream</button></div></form>
 </div>;
}


function StaffPage({token,user}) {
 const [staff,setStaff]=useState([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [error,setError]=useState(""),[notice,setNotice]=useState(""),[temporaryPassword,setTemporaryPassword]=useState("");
 const [showForm,setShowForm]=useState(false),[search,setSearch]=useState("");
 const [form,setForm]=useState({firstName:"",lastName:"",email:"",phone:"",staffNumber:"",qualification:"",role:"TEACHER"});
 const canManage=["HEADTEACHER","DEPUTY_HEADTEACHER"].includes(user?.role);
 async function load(){
  setLoading(true);setError("");
  try{const r=await fetch(`${API_BASE}/api/staff`,{headers:{Authorization:`Bearer ${token}`}});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not load staff register");setStaff(d.staff||[]);}
  catch(e){setError(e.message);}finally{setLoading(false);}
 }
 useEffect(()=>{load();},[]);
 async function save(e){
  e.preventDefault();setBusy(true);setError("");setNotice("");setTemporaryPassword("");
  try{const r=await fetch(`${API_BASE}/api/staff`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({...form,phone:form.phone||undefined,staffNumber:form.staffNumber||undefined,qualification:form.qualification||undefined})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not create staff account");setNotice(d.message);setTemporaryPassword(d.temporaryPassword);setForm({firstName:"",lastName:"",email:"",phone:"",staffNumber:"",qualification:"",role:"TEACHER"});setShowForm(false);await load();}
  catch(e){setError(e.message);}finally{setBusy(false);}
 }
 const visible=staff.filter(s=>`${s.firstName} ${s.lastName} ${s.email||""} ${s.teacherProfile?.staffNumber||""}`.toLowerCase().includes(search.toLowerCase()));
 return <div className="module-page">
  <div className="module-title-row"><div><p className="eyebrow">SCHOOL HUMAN RESOURCES</p><h1>Teachers & staff</h1><p className="muted">Manage authorised school staff accounts and professional records.</p></div>{canManage&&<button className="primary-action" onClick={()=>setShowForm(!showForm)}><UserRound size={16}/>{showForm?"Close form":"Register staff member"}</button>}</div>
  {notice&&<div className="module-success">{notice}</div>}{error&&<div className="module-error">{error}</div>}
  {temporaryPassword&&<section className="temporary-password"><strong>Temporary sign-in password — show this privately once</strong><code>{temporaryPassword}</code><p>The staff member should sign in and immediately change this password. Do not send it in a public group or store it in school records.</p></section>}
  {showForm&&canManage&&<form className="module-form" onSubmit={save}><div className="panel-heading"><div><h2>New staff account</h2><p>A unique temporary password will be generated and displayed once after saving.</p></div></div>
   <div className="form-grid"><label>First name *<input required maxLength="80" value={form.firstName} onChange={e=>setForm({...form,firstName:e.target.value})}/></label><label>Last name *<input required maxLength="80" value={form.lastName} onChange={e=>setForm({...form,lastName:e.target.value})}/></label><label>Official email *<input type="email" required value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label><label>Phone number<input type="tel" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></label><label>Staff / TSC number<input maxLength="40" value={form.staffNumber} onChange={e=>setForm({...form,staffNumber:e.target.value})}/></label><label>Highest qualification<input maxLength="160" value={form.qualification} onChange={e=>setForm({...form,qualification:e.target.value})}/></label><label>School role *<select value={form.role} onChange={e=>setForm({...form,role:e.target.value})}><option value="TEACHER">Teacher</option><option value="CLASS_TEACHER">Class teacher</option><option value="DEPUTY_HEADTEACHER">Deputy headteacher</option><option value="BURSAR">Bursar</option><option value="LIBRARIAN">Librarian</option><option value="STOREKEEPER">Storekeeper</option></select></label></div>
   <div className="form-actions"><button type="button" className="secondary-action" onClick={()=>setShowForm(false)}>Cancel</button><button className="primary-action" disabled={busy}>{busy?"Creating account…":"Create staff account"}</button></div>
  </form>}
  <section className="panel learners-panel"><div className="learners-toolbar"><div><h2>Staff register</h2><p>{staff.length} authorised staff accounts</p></div><div className="learner-search"><Search size={16}/><input placeholder="Search staff name, email or number" value={search} onChange={e=>setSearch(e.target.value)}/></div></div>
   {loading?<p className="empty-state">Loading staff register…</p>:visible.length===0?<p className="empty-state">No staff records found.</p>:<div className="table-scroll"><table className="learner-table"><thead><tr><th>Staff member</th><th>Staff no.</th><th>Role</th><th>Email</th><th>Phone</th><th>Status</th></tr></thead><tbody>{visible.map(s=><tr key={s.id}><td><strong>{s.firstName} {s.lastName}</strong></td><td>{s.teacherProfile?.staffNumber||"—"}</td><td>{s.role.replaceAll("_"," ")}</td><td>{s.email||"—"}</td><td>{s.phone||"—"}</td><td><span className="status-pill">{s.isActive?"Active":"Inactive"}</span></td></tr>)}</tbody></table></div>}
  </section>
 </div>;
}

export default function App(){
 const [active,setActive]=useState("Overview"); const [menuOpen,setMenuOpen]=useState(false);
 const [session,setSession]=useState(sessionStorage.getItem("ndere_session")||"");
 const [user,setUser]=useState(null); const [checking,setChecking]=useState(Boolean(session));
 useEffect(()=>{
  if(!session){setChecking(false);return;}
  fetch(`${API_BASE}/api/auth/me`,{headers:{Authorization:`Bearer ${session}`}})
   .then(async r=>{if(!r.ok) throw new Error("Session expired");return r.json();})
   .then(data=>setUser(data.user))
   .catch(()=>{sessionStorage.removeItem("ndere_session");setSession("");setUser(null);})
   .finally(()=>setChecking(false));
 },[session]);
 if(checking) return <div className="auth-screen"><div className="auth-loading">Opening secure school workspace…</div></div>;
 if(!session||!user) return <SignIn onSignedIn={data=>{setSession(data.token);setUser(data.user);}}/>;
 const signOut=()=>{sessionStorage.removeItem("ndere_session");setSession("");setUser(null);};
 return <div className="app-shell">
  <aside className={`sidebar ${menuOpen?"sidebar-open":""}`}>
   <div className="brand"><div className="brand-mark"><School size={25}/></div><div><strong>NDERE</strong><span>COMPREHENSIVE SCHOOL</span></div></div>
   <div className="school-switch"><i/>Public School<ChevronDown size={15}/></div>
   <nav>{nav.map(([label,Icon,section])=><div key={label}>{section&&<p className="nav-section">{section}</p>}<button className={`nav-link ${active===label?"active":""}`} onClick={()=>{setActive(label);setMenuOpen(false)}}><Icon size={18}/><span>{label}</span></button></div>)}</nav>
   <div className="sidebar-bottom"><div className="secure-note"><ShieldCheck size={17}/>Secure school workspace</div><button className="profile-mini profile-button" onClick={signOut} title="Sign out"><div className="avatar">{user.firstName?.[0]||"A"}</div><div><strong>{user.firstName} {user.lastName}</strong><span>{user.role?.replaceAll("_"," ")}</span></div><span className="signout-label">Sign out</span></button></div>
  </aside>
  <main className="main-area"><header className="topbar"><button className="icon-button mobile-menu" onClick={()=>setMenuOpen(!menuOpen)} aria-label="Toggle navigation"><Menu/></button><div className="breadcrumb">School workspace <span>/</span><strong>{active}</strong></div><div className="top-actions"><div className="search-box"><Search size={16}/><input placeholder="Search school records..." aria-label="Search school records"/></div><button className="icon-button notification" aria-label="Notifications"><Bell size={19}/><i/></button><div className="top-avatar">{user.firstName?.[0]||"A"}</div></div></header>
   <div className="page-content">{active==="Students" ? <StudentsPage token={session}/> : active==="Academics" ? <AcademicsPage token={session}/> : active==="Teachers & Staff" ? <StaffPage token={session} user={user}/> : <><div className="welcome-row"><div><p className="eyebrow">SCHOOL MANAGEMENT OVERVIEW</p><h1>Good day, {user.firstName}</h1><p className="muted">Welcome to your NDERE school management workspace.</p></div><div className="year-pill"><CalendarDays size={16}/>Academic year <strong>Not configured</strong></div></div>
    <div className="setup-banner"><div className="banner-icon"><CircleAlert size={21}/></div><div><strong>Foundation setup in progress</strong><p>This is a demonstration dashboard. Configure the official school profile, academic year, classes and authorised users before entering school records.</p></div><span className="banner-tag">SETUP</span></div>
    <div className="section-heading"><div><h2>School at a glance</h2><p>Verified school statistics will appear here once records are connected.</p></div><button className="text-action" onClick={()=>setActive("Reports")}>View reports <ArrowUpRight size={15}/></button></div>
    <div className="stats-grid">{stats.map(([label,value,note,Icon,tone])=><article className="stat-card" key={label}><div className={`stat-icon ${tone}`}><Icon size={20}/></div><p>{label}</p><strong className="stat-value">{value}</strong><span>{note}</span></article>)}</div>
    <div className="content-grid"><section className="panel"><div className="panel-heading"><div><h2>School setup checklist</h2><p>Complete these steps before daily operations begin.</p></div><span className="progress-label">0 of 6</span></div>
     {[[ "School profile","Set the official school name and details",School],["Academic structure","Configure Grades 1–9 and streams",GraduationCap],["Academic calendar","Create academic year and terms",CalendarDays],["Staff accounts","Register authorised teachers and staff",Users],["Learner register","Set up admissions and learner records",FileText],["Finance configuration","Approve fee categories and payment controls",Wallet]].map(([title,desc,Icon])=><div className="check-row" key={title}><div className="check-icon"><Icon size={17}/></div><div><strong>{title}</strong><span>{desc}</span></div><span className="pending">Pending</span></div>)}
    </section><section className="panel"><div className="panel-heading"><div><h2>Quick actions</h2><p>Common administration tasks</p></div></div>{[["School profile",School],["Manage users",Users],["Academic setup",GraduationCap],["Financial settings",Wallet],["Audit records",FileText]].map(([label,Icon])=><button className="quick-action" key={label} onClick={()=>setActive(label)}><Icon size={17}/><span>{label}</span><ArrowUpRight size={15}/></button>)}<div className="privacy-card"><ShieldCheck size={19}/><div><strong>Privacy by design</strong><p>Use fictional data during development. Protect learner information and restrict access by role.</p></div></div></section></div>
    <footer>© {new Date().getFullYear()} NDERE Comprehensive School <span>•</span> Demonstration environment</footer></>}
   </div>
  </main>
 </div>
}
