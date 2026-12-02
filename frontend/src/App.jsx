import { useEffect, useState } from "react";
import { LayoutDashboard, Users, GraduationCap, Wallet, ClipboardCheck, CalendarDays, Library, BarChart3, Bell, Search, Menu, ChevronDown, ArrowUpRight, CircleAlert, School, Settings, ShieldCheck, UserRound, FileText } from "lucide-react";

const nav = [
  ["Overview",LayoutDashboard,"MAIN"],["Students",Users],["Academics",GraduationCap],["Attendance",ClipboardCheck],["Assessments",FileText],["Finance",Wallet],
  ["Teachers & Staff",UserRound,"SCHOOL"],["Guardians",Users,"SCHOOL"],["My Children",Users,"FAMILY"],["Timetable",CalendarDays],["Learning Resources",Library],["Reports",BarChart3],["Administration",Settings]
];
const stats = [
  ["Enrolled learners","—","Connect learner records",Users,"blue"],
  ["Teaching staff","—","Staff register not configured",GraduationCap,"green"],
  ["Attendance today","—","Awaiting today's register",ClipboardCheck,"gold"],
  ["Fee collections","—","No live finance data connected",Wallet,"violet"]
];
const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

function SignIn({ onSignedIn }) {
 const [email,setEmail]=useState(""); const [password,setPassword]=useState(""); const [confirmPassword,setConfirmPassword]=useState("");
 const [inviteToken]=useState(()=>new URLSearchParams(window.location.search).get("guardianInvite")||"");
 const [busy,setBusy]=useState(false); const [error,setError]=useState("");
 async function submit(e){
  e.preventDefault(); setBusy(true); setError("");
  try {
   if(inviteToken&&password!==confirmPassword)throw new Error("The passwords do not match");
   const endpoint=inviteToken?"/api/auth/guardian-invitations/accept":"/api/auth/login";
   const payload=inviteToken?{token:inviteToken,password}:{email,password};
   const response=await fetch(`${API_BASE}${endpoint}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
   const data=await response.json();
   if(!response.ok) throw new Error(data.error||"Unable to sign in");
   sessionStorage.setItem("ndere_session",data.token); onSignedIn(data);
  } catch(err){setError(err.message==="Failed to fetch"?"Could not reach the school server. Please try again shortly.":err.message);}
  finally{setBusy(false);}
 }
 return <div className="auth-screen"><form className="auth-card" onSubmit={submit}>
  <div className="auth-brand"><div className="brand-mark"><School size={25}/></div><div><strong>NDERE</strong><span>COMPREHENSIVE SCHOOL</span></div></div>
  <p className="eyebrow">{inviteToken?"GUARDIAN ACCOUNT ACTIVATION":"SECURE SCHOOL WORKSPACE"}</p><h1>{inviteToken?"Activate your family portal":"Welcome back"}</h1><p className="auth-muted">{inviteToken?"Create a private password to access your linked learner records.":"Sign in with your authorised school account."}</p>
  {!inviteToken&&<><label>Email address</label><input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@school.org"/></>}
  <label>{inviteToken?"Create password":"Password"}</label><input type="password" autoComplete={inviteToken?"new-password":"current-password"} required minLength={inviteToken?12:1} value={password} onChange={e=>setPassword(e.target.value)} placeholder={inviteToken?"At least 12 characters":"Enter your password"}/>
  {inviteToken&&<><label>Confirm password</label><input type="password" autoComplete="new-password" required minLength={12} value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} placeholder="Enter the same password again"/></> }
  {error&&<div className="auth-error" role="alert">{error}</div>}
  <button className="auth-submit" disabled={busy}>{busy?"Please wait…":inviteToken?"Activate guardian account":"Sign in securely"}</button>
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
 const [grades,setGrades]=useState([]),[years,setYears]=useState([]),[students,setStudents]=useState([]);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [gradeLevel,setGradeLevel]=useState("1"),[streamName,setStreamName]=useState("A");
 const [yearForm,setYearForm]=useState({name:String(new Date().getFullYear()),startDate:"",endDate:"",isCurrent:true});
 const [enrolForm,setEnrolForm]=useState({studentId:"",classStreamId:"",academicYearId:""});
 const headers={Authorization:`Bearer ${token}`};
 async function load(){
  setLoading(true);setError("");
  try{
   const [g,y,s]=await Promise.all([
    fetch(`${API_BASE}/api/academics/grades`,{headers}),fetch(`${API_BASE}/api/academics/years`,{headers}),fetch(`${API_BASE}/api/students?pageSize=50`,{headers})
   ]);
   const [gd,yd,sd]=await Promise.all([g.json(),y.json(),s.json()]);
   if(!g.ok||!y.ok||!s.ok)throw new Error(gd.error||yd.error||sd.error||"Could not load school setup");
   setGrades(gd.grades||[]);setYears(yd.years||[]);setStudents(sd.students||[]);
   if(!enrolForm.academicYearId&&yd.years?.length)setEnrolForm(v=>({...v,academicYearId:yd.years.find(x=>x.isCurrent)?.id||yd.years[0].id}));
  }catch(e){setError(e.message);}finally{setLoading(false);}
 }
 useEffect(()=>{load();},[]);
 async function initialize(){setBusy(true);setError("");setNotice("");try{const r=await fetch(`${API_BASE}/api/academics/initialize-grades`,{method:"POST",headers});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not initialise grades");setNotice(d.message);await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function addStream(e){e.preventDefault();setBusy(true);setError("");setNotice("");try{const r=await fetch(`${API_BASE}/api/academics/streams`,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify({gradeLevel:Number(gradeLevel),name:streamName})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not add stream");setNotice(`${d.stream.grade} · ${d.stream.name} added.`);await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function addYear(e){e.preventDefault();setBusy(true);setError("");setNotice("");try{const r=await fetch(`${API_BASE}/api/academics/years`,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(yearForm)});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not create academic year");setNotice("Academic year created.");setYearForm({name:String(new Date().getFullYear()),startDate:"",endDate:"",isCurrent:false});await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function enrol(e){e.preventDefault();setBusy(true);setError("");setNotice("");try{const r=await fetch(`${API_BASE}/api/enrollments`,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(enrolForm)});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not enrol learner");setNotice(d.message);setEnrolForm(v=>({...v,studentId:""}));}catch(e){setError(e.message);}finally{setBusy(false);}}
 const streams=grades.flatMap(g=>(g.streams||[]).map(s=>({id:s.id,label:`${g.name} · ${s.name}`})));
 return <div className="module-page">
  <div className="module-title-row"><div><p className="eyebrow">CBC ACADEMIC STRUCTURE</p><h1>Academic setup & enrolment</h1><p className="muted">Configure Grades 1–9, class streams, academic years and learner class placement.</p></div><button className="primary-action" onClick={initialize} disabled={busy}><GraduationCap size={16}/>{busy?"Working…":"Prepare Grades 1–9"}</button></div>
  {notice&&<div className="module-success">{notice}</div>}{error&&<div className="module-error">{error}</div>}
  <section className="panel"><div className="panel-heading"><div><h2>Grade structure</h2><p>Prepare the school's primary and junior school grades.</p></div><span className="progress-label">{grades.length} of 9 grades</span></div>
   {loading?<p className="empty-state">Loading academic structure…</p>:<div className="grade-grid">{Array.from({length:9},(_,i)=>grades.find(g=>g.level===i+1)).map((g,i)=><div className="grade-card" key={i}><span>GRADE</span><strong>{i+1}</strong><small>{g?`${g._count?.streams||0} streams configured`:"Not created yet"}</small></div>)}</div>}
  </section>
  <form className="module-form" onSubmit={addStream}><div className="panel-heading"><div><h2>Add a class stream</h2><p>For example Grade 1 · A or Grade 4 · B.</p></div></div><div className="stream-form-row"><label>Grade<select value={gradeLevel} onChange={e=>setGradeLevel(e.target.value)}>{Array.from({length:9},(_,i)=><option key={i+1} value={i+1}>Grade {i+1}</option>)}</select></label><label>Stream name<input required maxLength="30" value={streamName} onChange={e=>setStreamName(e.target.value)}/></label><button className="primary-action" disabled={busy}>Add stream</button></div></form>
  <form className="module-form" onSubmit={addYear}><div className="panel-heading"><div><h2>Academic year</h2><p>Create the official school year before placing learners into classes.</p></div></div><div className="form-grid"><label>Year name *<input required maxLength="30" value={yearForm.name} onChange={e=>setYearForm({...yearForm,name:e.target.value})}/></label><label>Start date *<input required type="date" value={yearForm.startDate} onChange={e=>setYearForm({...yearForm,startDate:e.target.value})}/></label><label>End date *<input required type="date" value={yearForm.endDate} onChange={e=>setYearForm({...yearForm,endDate:e.target.value})}/></label><label className="check-field"><input type="checkbox" checked={yearForm.isCurrent} onChange={e=>setYearForm({...yearForm,isCurrent:e.target.checked})}/> Set as current academic year</label></div><div className="form-actions"><button className="primary-action" disabled={busy}>Save academic year</button></div></form>
  <section className="panel"><div className="panel-heading"><div><h2>Academic years</h2><p>{years.length} year records configured.</p></div></div>{years.length===0?<p className="empty-state">No academic year created yet.</p>:<div className="table-scroll"><table className="learner-table"><thead><tr><th>Year</th><th>Start</th><th>End</th><th>Status</th></tr></thead><tbody>{years.map(y=><tr key={y.id}><td><strong>{y.name}</strong></td><td>{new Date(y.startDate).toLocaleDateString()}</td><td>{new Date(y.endDate).toLocaleDateString()}</td><td><span className="status-pill">{y.isCurrent?"Current":"Archived"}</span></td></tr>)}</tbody></table></div>}</section>
  <form className="module-form" onSubmit={enrol}><div className="panel-heading"><div><h2>Enrol learner into a class</h2><p>A learner can have one enrolment per academic year.</p></div></div><div className="form-grid"><label>Learner *<select required value={enrolForm.studentId} onChange={e=>setEnrolForm({...enrolForm,studentId:e.target.value})}><option value="">Choose learner</option>{students.map(s=><option key={s.id} value={s.id}>{s.admissionNumber} — {s.firstName} {s.lastName}</option>)}</select></label><label>Class stream *<select required value={enrolForm.classStreamId} onChange={e=>setEnrolForm({...enrolForm,classStreamId:e.target.value})}><option value="">Choose class</option>{streams.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label><label>Academic year *<select required value={enrolForm.academicYearId} onChange={e=>setEnrolForm({...enrolForm,academicYearId:e.target.value})}><option value="">Choose year</option>{years.map(y=><option key={y.id} value={y.id}>{y.name}{y.isCurrent?" (Current)":""}</option>)}</select></label></div><div className="form-actions"><button className="primary-action" disabled={busy||!streams.length||!years.length}>Enrol learner</button></div></form>
 </div>;
}

function AttendancePage({token}) {
 const [years,setYears]=useState([]),[grades,setGrades]=useState([]),[learners,setLearners]=useState([]);
 const [yearId,setYearId]=useState(""),[streamId,setStreamId]=useState(""),[date,setDate]=useState(new Date().toISOString().slice(0,10));
 const [sessionName,setSessionName]=useState("FULL_DAY"),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const headers={Authorization:`Bearer ${token}`};
 const streams=grades.flatMap(g=>(g.streams||[]).map(s=>({id:s.id,label:`${g.name} · ${s.name}`})));
 useEffect(()=>{Promise.all([fetch(`${API_BASE}/api/academics/years`,{headers}),fetch(`${API_BASE}/api/academics/grades`,{headers})]).then(async rs=>{const [y,g]=await Promise.all(rs.map(r=>r.json()));if(!rs[0].ok||!rs[1].ok)throw new Error(y.error||g.error||"Could not load attendance setup");setYears(y.years||[]);setGrades(g.grades||[]);setYearId(y.years?.find(x=>x.isCurrent)?.id||y.years?.[0]?.id||"");}).catch(e=>setError(e.message));},[]);
 async function load(){if(!yearId||!streamId||!date)return;setLoading(true);setError("");setNotice("");try{const q=new URLSearchParams({academicYearId:yearId,classStreamId:streamId,date,session:sessionName});const r=await fetch(`${API_BASE}/api/attendance?${q}`,{headers});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not load class attendance");setLearners((d.learners||[]).map(l=>({...l,status:l.status||"PRESENT"})));}catch(e){setError(e.message);}finally{setLoading(false);}}
 useEffect(()=>{if(yearId&&streamId)load();},[yearId,streamId,date,sessionName]);
 async function save(){setBusy(true);setError("");setNotice("");try{const r=await fetch(`${API_BASE}/api/attendance/bulk`,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify({academicYearId:yearId,classStreamId:streamId,date,session:sessionName,records:learners.map(l=>({studentId:l.id,status:l.status}))})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not save attendance");setNotice(`${d.message} (${d.count} learners)`);}catch(e){setError(e.message);}finally{setBusy(false);}}
 const change=(id,status)=>setLearners(prev=>prev.map(l=>l.id===id?{...l,status}:l));
 return <div className="module-page"><div className="module-title-row"><div><p className="eyebrow">DAILY SCHOOL OPERATIONS</p><h1>Class attendance</h1><p className="muted">Mark and save attendance for learners enrolled in each class.</p></div><button className="primary-action" onClick={save} disabled={busy||!learners.length}>{busy?"Saving…":"Save attendance"}</button></div>
 {notice&&<div className="module-success">{notice}</div>}{error&&<div className="module-error">{error}</div>}
 <section className="module-form"><div className="form-grid"><label>Academic year<select value={yearId} onChange={e=>setYearId(e.target.value)}><option value="">Select year</option>{years.map(y=><option key={y.id} value={y.id}>{y.name}</option>)}</select></label><label>Class stream<select value={streamId} onChange={e=>setStreamId(e.target.value)}><option value="">Select class</option>{streams.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label><label>Attendance date<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><label>Session<select value={sessionName} onChange={e=>setSessionName(e.target.value)}><option value="FULL_DAY">Full day</option><option value="MORNING">Morning</option><option value="AFTERNOON">Afternoon</option></select></label></div></section>
 <section className="panel learners-panel"><div className="learners-toolbar"><div><h2>Class register</h2><p>{learners.length} enrolled learners</p></div><div className="progress-label">{learners.filter(l=>l.status==="PRESENT").length} present · {learners.filter(l=>l.status==="ABSENT").length} absent</div></div>
 {loading?<p className="empty-state">Loading class register…</p>:!streamId||!yearId?<p className="empty-state">Choose an academic year and class stream to load the register.</p>:learners.length===0?<p className="empty-state">No active learners are enrolled in this class for the selected year.</p>:<div className="table-scroll"><table className="learner-table"><thead><tr><th>Admission no.</th><th>Learner</th><th>Attendance status</th></tr></thead><tbody>{learners.map(l=><tr key={l.id}><td>{l.admissionNumber}</td><td><strong>{l.firstName} {l.middleName||""} {l.lastName}</strong></td><td><select className="attendance-select" value={l.status} onChange={e=>change(l.id,e.target.value)}><option value="PRESENT">Present</option><option value="ABSENT">Absent</option><option value="LATE">Late</option><option value="EXCUSED">Excused</option></select></td></tr>)}</tbody></table></div>}
 </section></div>;
}


function AssessmentsPage({token,user}) {
 const [subjects,setSubjects]=useState([]),[grades,setGrades]=useState([]),[years,setYears]=useState([]),[assessments,setAssessments]=useState([]);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [subjectName,setSubjectName]=useState(""),[subjectCode,setSubjectCode]=useState("");
 const [form,setForm]=useState({title:"",kind:"FORMATIVE",maxScore:"100",assessmentDate:new Date().toISOString().slice(0,10),classStreamId:"",subjectId:"",academicYearId:"",termId:""});
 const headers={Authorization:`Bearer ${token}`},manager=["HEADTEACHER","DEPUTY_HEADTEACHER"].includes(user?.role);
 const streams=grades.flatMap(g=>(g.streams||[]).map(s=>({id:s.id,label:`${g.name} · ${s.name}`})));
 async function load(){setLoading(true);setError("");try{
  const paths=["/api/academics/subjects","/api/academics/grades","/api/academics/years","/api/academics/assessments"];
  const rs=await Promise.all(paths.map(p=>fetch(API_BASE+p,{headers}))),ds=await Promise.all(rs.map(r=>r.json()));
  const bad=rs.findIndex(r=>!r.ok);if(bad>=0)throw new Error(ds[bad].error||"Could not load assessment workspace");
  setSubjects(ds[0].subjects||[]);setGrades(ds[1].grades||[]);setYears(ds[2].years||[]);setAssessments(ds[3].assessments||[]);
  if(ds[2].years?.length)setForm(v=>({...v,academicYearId:v.academicYearId||ds[2].years.find(y=>y.isCurrent)?.id||ds[2].years[0].id}));
 }catch(e){setError(e.message);}finally{setLoading(false);}}
 useEffect(()=>{load();},[]);
 async function addSubject(e){e.preventDefault();setBusy(true);setError("");setNotice("");try{const r=await fetch(API_BASE+"/api/academics/subjects",{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify({name:subjectName,code:subjectCode||undefined})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not add subject");setSubjectName("");setSubjectCode("");setNotice("Subject added.");await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function publishAssessment(id){setBusy(true);setError("");setNotice("");try{const r=await fetch(API_BASE+`/api/academics/assessments/${id}/publish`,{method:"POST",headers});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not publish assessment");setNotice(d.message);await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function createAssessment(e){e.preventDefault();setBusy(true);setError("");setNotice("");try{const payload={...form,maxScore:form.maxScore?Number(form.maxScore):undefined,termId:form.termId||undefined};const r=await fetch(API_BASE+"/api/academics/assessments",{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(payload)});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not create assessment");setNotice("Assessment created successfully.");setForm(v=>({...v,title:""}));await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <div className="module-page">
  <div className="module-title-row"><div><p className="eyebrow">COMPETENCY-BASED CURRICULUM</p><h1>Assessments & learning progress</h1><p className="muted">Set up learning areas and create class assessments with controlled teacher access.</p></div></div>
  {notice&&<div className="module-success">{notice}</div>}{error&&<div className="module-error">{error}</div>}
  {manager&&<form className="module-form" onSubmit={addSubject}><div className="panel-heading"><div><h2>Learning areas / subjects</h2><p>Maintain the subjects taught at this school.</p></div></div><div className="stream-form-row"><label>Subject name<input required maxLength="100" value={subjectName} onChange={e=>setSubjectName(e.target.value)} placeholder="e.g. Mathematics"/></label><label>Subject code<input maxLength="20" value={subjectCode} onChange={e=>setSubjectCode(e.target.value)} placeholder="Optional"/></label><button className="primary-action" disabled={busy}>Add subject</button></div></form>}
  <section className="panel"><div className="panel-heading"><div><h2>School learning areas</h2><p>{subjects.length} subjects configured.</p></div></div>{subjects.length?<div className="grade-grid">{subjects.map(s=><div className="grade-card" key={s.id}><span>{s.code||"SUBJECT"}</span><strong style={{fontSize:17}}>{s.name}</strong><small>Active learning area</small></div>)}</div>:<p className="empty-state">No subjects configured yet. A school leader can add the official learning areas.</p>}</section>
  <form className="module-form" onSubmit={createAssessment}><div className="panel-heading"><div><h2>Create assessment</h2><p>Choose the actual class, subject and academic year.</p></div></div><div className="form-grid">
   <label>Assessment title *<input required maxLength="120" value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="e.g. Term 1 Mathematics task"/></label>
   <label>Assessment type<select value={form.kind} onChange={e=>setForm({...form,kind:e.target.value})}><option value="FORMATIVE">Formative</option><option value="SUMMATIVE">Summative</option><option value="PROJECT">Project</option><option value="OBSERVATION">Observation</option></select></label>
   <label>Class stream *<select required value={form.classStreamId} onChange={e=>setForm({...form,classStreamId:e.target.value})}><option value="">Select class</option>{streams.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
   <label>Subject *<select required value={form.subjectId} onChange={e=>setForm({...form,subjectId:e.target.value})}><option value="">Select subject</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   <label>Academic year *<select required value={form.academicYearId} onChange={e=>setForm({...form,academicYearId:e.target.value})}><option value="">Select year</option>{years.map(y=><option key={y.id} value={y.id}>{y.name}</option>)}</select></label>
   <label>Maximum score<input type="number" min="0.01" step="0.01" value={form.maxScore} onChange={e=>setForm({...form,maxScore:e.target.value})}/></label>
   <label>Assessment date *<input required type="date" value={form.assessmentDate} onChange={e=>setForm({...form,assessmentDate:e.target.value})}/></label>
  </div><div className="form-actions"><button className="primary-action" disabled={busy||!subjects.length||!streams.length||!years.length}>{busy?"Saving…":"Create assessment"}</button></div></form>
  <section className="panel learners-panel"><div className="learners-toolbar"><div><h2>Assessment register</h2><p>{assessments.length} assessments created.</p></div></div>{loading?<p className="empty-state">Loading assessments…</p>:assessments.length===0?<p className="empty-state">No assessments have been created yet.</p>:<div className="table-scroll"><table className="learner-table"><thead><tr><th>Assessment</th><th>Class</th><th>Subject</th><th>Type</th><th>Date</th><th>Results</th><th>Parent visibility</th><th>Action</th></tr></thead><tbody>{assessments.map(a=><tr key={a.id}><td><strong>{a.title}</strong></td><td>{a.classStream.grade.name} · {a.classStream.name}</td><td>{a.subject.name}</td><td>{a.kind}</td><td>{new Date(a.assessmentDate).toLocaleDateString()}</td><td>{a._count.results} entered</td><td>{a.publishedAt?"Published":"Draft — private"}</td><td>{manager&&!a.publishedAt?<button className="secondary-action" disabled={busy||a._count.results===0} onClick={()=>publishAssessment(a.id)}>Review & publish</button>:a.publishedAt?"Published":"Awaiting school review"}</td></tr>)}</tbody></table></div>}</section>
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


function FinancePage({token,user}) {
 const [data,setData]=useState({summary:{learners:0,billed:0,collected:0,outstanding:0},accounts:[],payments:[]});
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [charge,setCharge]=useState({studentId:"",description:"",category:"Tuition",amount:"",academicYear:""});
 const [payment,setPayment]=useState({studentId:"",amount:"",method:"CASH",payerPhone:""});
 const canManage=["HEADTEACHER","DEPUTY_HEADTEACHER","BURSAR"].includes(user?.role);
 const headers={Authorization:`Bearer ${token}`};
 async function load(){setLoading(true);setError("");try{const r=await fetch(API_BASE+"/api/finance/summary",{headers});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not load finance records");setData(d);if(d.accounts?.length){setCharge(v=>({...v,studentId:v.studentId||d.accounts[0].id}));setPayment(v=>({...v,studentId:v.studentId||d.accounts[0].id}));}}catch(e){setError(e.message);}finally{setLoading(false);}}
 useEffect(()=>{load();},[]);
 async function submit(path,body,success){setBusy(true);setError("");setNotice("");try{const r=await fetch(API_BASE+path,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw new Error(d.error||"Request failed");setNotice(d.message||success);await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function verify(id){setBusy(true);setError("");setNotice("");try{const r=await fetch(API_BASE+`/api/finance/payments/${id}/verify`,{method:"POST",headers});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not verify payment");setNotice(d.message);await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
 const money=n=>"KES "+Number(n||0).toLocaleString("en-KE",{minimumFractionDigits:2,maximumFractionDigits:2});
 return <div className="module-page">
  <div className="module-title-row"><div><p className="eyebrow">SCHOOL FINANCE & ACCOUNTABILITY</p><h1>Fees, payments & receipts</h1><p className="muted">Manage learner fee charges and record payments with verification before balances are updated.</p></div></div>
  {notice&&<div className="module-success">{notice}</div>}{error&&<div className="module-error">{error}</div>}
  <div className="stats-grid"><article className="stat-card"><p>Fee charges</p><strong className="stat-value">{money(data.summary.billed)}</strong><span>Recorded learner charges</span></article><article className="stat-card"><p>Verified collections</p><strong className="stat-value">{money(data.summary.collected)}</strong><span>Confirmed payments only</span></article><article className="stat-card"><p>Outstanding</p><strong className="stat-value">{money(data.summary.outstanding)}</strong><span>Charges less verified payments</span></article><article className="stat-card"><p>Active learners</p><strong className="stat-value">{data.summary.learners}</strong><span>In this school register</span></article></div>
  {canManage&&<><form className="module-form" onSubmit={e=>{e.preventDefault();submit("/api/finance/charges",{...charge,amount:Number(charge.amount)},"Fee charge added.");}}><div className="panel-heading"><div><h2>Add learner fee charge</h2><p>Only apply approved charges. Confirm school fee policy before entering amounts.</p></div></div><div className="form-grid"><label>Learner *<select required value={charge.studentId} onChange={e=>setCharge({...charge,studentId:e.target.value})}><option value="">Select learner</option>{data.accounts.map(a=><option key={a.id} value={a.id}>{a.admissionNumber} · {a.name}</option>)}</select></label><label>Fee description *<input required maxLength="160" value={charge.description} onChange={e=>setCharge({...charge,description:e.target.value})} placeholder="e.g. Approved term charge"/></label><label>Category *<select value={charge.category} onChange={e=>setCharge({...charge,category:e.target.value})}><option>Tuition</option><option>Activity</option><option>Boarding</option><option>Transport</option><option>Other approved charge</option></select></label><label>Amount (KES) *<input required type="number" min="0.01" step="0.01" value={charge.amount} onChange={e=>setCharge({...charge,amount:e.target.value})}/></label><label>Academic year<input maxLength="20" value={charge.academicYear} onChange={e=>setCharge({...charge,academicYear:e.target.value})} placeholder="e.g. 2026"/></label></div><div className="form-actions"><button className="primary-action" disabled={busy||!data.accounts.length}>Add fee charge</button></div></form>
  <form className="module-form" onSubmit={e=>{e.preventDefault();submit("/api/finance/payments",{...payment,amount:Number(payment.amount),payerPhone:payment.payerPhone||undefined},"Payment recorded.");}}><div className="panel-heading"><div><h2>Record an in-person payment</h2><p>Cash, bank and other offline payments remain pending until a bursar or school leader verifies them.</p></div></div><div className="form-grid"><label>Learner *<select required value={payment.studentId} onChange={e=>setPayment({...payment,studentId:e.target.value})}><option value="">Select learner</option>{data.accounts.map(a=><option key={a.id} value={a.id}>{a.admissionNumber} · {a.name}</option>)}</select></label><label>Amount (KES) *<input required type="number" min="0.01" step="0.01" value={payment.amount} onChange={e=>setPayment({...payment,amount:e.target.value})}/></label><label>Payment method<select value={payment.method} onChange={e=>setPayment({...payment,method:e.target.value})}><option value="CASH">Cash</option><option value="BANK">Bank deposit / transfer</option><option value="OTHER">Other approved method</option></select></label><label>Payer phone (optional)<input type="tel" value={payment.payerPhone} onChange={e=>setPayment({...payment,payerPhone:e.target.value})}/></label></div><div className="form-actions"><button className="primary-action" disabled={busy||!data.accounts.length}>Record pending payment</button></div></form></>}
  <section className="panel learners-panel"><div className="learners-toolbar"><div><h2>Learner fee balances</h2><p>Only verified payments reduce the outstanding balance.</p></div></div>{loading?<p className="empty-state">Loading finance records…</p>:data.accounts.length===0?<p className="empty-state">No active learner records are available yet.</p>:<div className="table-scroll"><table className="learner-table"><thead><tr><th>Admission no.</th><th>Learner</th><th>Charges</th><th>Paid</th><th>Balance</th></tr></thead><tbody>{data.accounts.map(a=><tr key={a.id}><td>{a.admissionNumber}</td><td><strong>{a.name}</strong></td><td>{money(a.charged)}</td><td>{money(a.paid)}</td><td><strong>{money(a.balance)}</strong></td></tr>)}</tbody></table></div>}</section>
  <section className="panel learners-panel"><div className="learners-toolbar"><div><h2>Recent payment register</h2><p>Pending payments require verification before a receipt is final.</p></div></div>{data.payments.length===0?<p className="empty-state">No payment records yet.</p>:<div className="table-scroll"><table className="learner-table"><thead><tr><th>Reference</th><th>Learner</th><th>Amount</th><th>Method</th><th>Status</th><th>Official receipt</th><th>Action</th></tr></thead><tbody>{data.payments.map(p=><tr key={p.id}><td>{p.providerReference||p.id}</td><td>{p.student.admissionNumber} · {p.student.firstName} {p.student.lastName}</td><td>{money(p.amount)}</td><td>{p.method}</td><td><span className="status-pill">{p.status}</span></td><td>{p.receiptNumber||"—"}</td><td>{p.status==="PENDING"&&canManage?<button className="secondary-action" disabled={busy} onClick={()=>verify(p.id)}>Verify & issue receipt</button>:p.status==="CONFIRMED"?"Receipt issued":"—"}</td></tr>)}</tbody></table></div>}</section>
  <p className="muted">M-Pesa is not enabled in this register. It will only be activated after Daraja credentials, callback signature/validation, transaction matching and reconciliation are configured. Never treat an SMS or screenshot as payment confirmation.</p>
 </div>;
}


function TimetablePage({token,user}){
 const [entries,setEntries]=useState([]),[streams,setStreams]=useState([]),[subjects,setSubjects]=useState([]),[years,setYears]=useState([]);
 const [form,setForm]=useState({classStreamId:"",subjectId:"",academicYearId:"",dayOfWeek:1,startTime:"08:00",endTime:"08:40",room:""});
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const headers={Authorization:`Bearer ${token}`},manager=["HEADTEACHER","DEPUTY_HEADTEACHER"].includes(user?.role);
 async function load(){try{const [t,g,s,y]=await Promise.all([fetch(API_BASE+"/api/timetable",{headers}),fetch(API_BASE+"/api/academics/grades",{headers}),fetch(API_BASE+"/api/academics/subjects",{headers}),fetch(API_BASE+"/api/academics/years",{headers})]);const [td,gd,sd,yd]=await Promise.all([t.json(),g.json(),s.json(),y.json()]);if(!t.ok||!g.ok||!s.ok||!y.ok)throw new Error(td.error||gd.error||sd.error||yd.error||"Could not load timetable");setEntries(td.entries||[]);setStreams((gd.grades||[]).flatMap(x=>(x.streams||[]).map(z=>({id:z.id,label:x.name+" · "+z.name}))));setSubjects(sd.subjects||[]);setYears(yd.years||[]);if(yd.years?.length)setForm(v=>({...v,academicYearId:v.academicYearId||yd.years.find(x=>x.isCurrent)?.id||yd.years[0].id}));}catch(e){setError(e.message);}}
 useEffect(()=>{load();},[]);
 async function save(e){e.preventDefault();setBusy(true);setError("");setNotice("");try{const r=await fetch(API_BASE+"/api/timetable",{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify({...form,dayOfWeek:Number(form.dayOfWeek)})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not save timetable entry");setNotice("Lesson added to the timetable.");await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
 const days=["","Monday","Tuesday","Wednesday","Thursday","Friday"];
 return <div className="module-page"><div className="module-title-row"><div><p className="eyebrow">TEACHING & LEARNING</p><h1>Class timetable</h1><p className="muted">Build the weekly timetable and prevent class or teacher time clashes.</p></div></div>{notice&&<div className="module-success">{notice}</div>}{error&&<div className="module-error">{error}</div>}
 {manager&&<form className="module-form" onSubmit={save}><div className="panel-heading"><div><h2>Add a lesson</h2><p>Set the class, learning area, academic year and lesson period.</p></div></div><div className="form-grid"><label>Class stream<select required value={form.classStreamId} onChange={e=>setForm({...form,classStreamId:e.target.value})}><option value="">Select class</option>{streams.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label><label>Learning area<select required value={form.subjectId} onChange={e=>setForm({...form,subjectId:e.target.value})}><option value="">Select subject</option>{subjects.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>Academic year<select required value={form.academicYearId} onChange={e=>setForm({...form,academicYearId:e.target.value})}><option value="">Select year</option>{years.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>Day<select value={form.dayOfWeek} onChange={e=>setForm({...form,dayOfWeek:e.target.value})}>{days.slice(1).map((d,i)=><option key={d} value={i+1}>{d}</option>)}</select></label><label>Start time<input type="time" required value={form.startTime} onChange={e=>setForm({...form,startTime:e.target.value})}/></label><label>End time<input type="time" required value={form.endTime} onChange={e=>setForm({...form,endTime:e.target.value})}/></label><label>Room (optional)<input maxLength="40" value={form.room} onChange={e=>setForm({...form,room:e.target.value})}/></label></div><div className="form-actions"><button className="primary-action" disabled={busy||!streams.length||!subjects.length||!years.length}>{busy?"Saving…":"Add lesson"}</button></div></form>}
 <section className="panel learners-panel"><div className="learners-toolbar"><div><h2>Weekly lessons</h2><p>{entries.length} timetable entries</p></div></div>{entries.length===0?<p className="empty-state">No lessons configured. Add subjects, streams and an academic year first.</p>:<div className="table-scroll"><table className="learner-table"><thead><tr><th>Day</th><th>Time</th><th>Class</th><th>Learning area</th><th>Teacher</th><th>Room</th></tr></thead><tbody>{entries.map(x=><tr key={x.id}><td>{days[x.dayOfWeek]}</td><td>{x.startTime}–{x.endTime}</td><td>{x.classStream.grade.name} · {x.classStream.name}</td><td>{x.subject.name}</td><td>{x.teacherProfile?x.teacherProfile.user.firstName+" "+x.teacherProfile.user.lastName:"Not assigned"}</td><td>{x.room||"—"}</td></tr>)}</tbody></table></div>}</section></div>;
}
function ReportsPage({token}){
 const [students,setStudents]=useState([]),[studentId,setStudentId]=useState(""),[report,setReport]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const headers={Authorization:`Bearer ${token}`};
 useEffect(()=>{fetch(API_BASE+"/api/students?pageSize=50",{headers}).then(r=>r.json()).then(d=>setStudents(d.students||[])).catch(()=>setError("Could not load learners"));},[]);
 async function generate(){if(!studentId)return;setBusy(true);setError("");setReport(null);try{const r=await fetch(API_BASE+`/api/timetable/report/${studentId}`,{headers});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not generate report");setReport(d.report);}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <div className="module-page"><div className="module-title-row"><div><p className="eyebrow">LEARNER PERFORMANCE</p><h1>Progress reports</h1><p className="muted">Review recorded CBC assessment outcomes for an enrolled learner.</p></div></div>{error&&<div className="module-error">{error}</div>}<section className="module-form"><div className="form-grid"><label>Select learner<select value={studentId} onChange={e=>{setStudentId(e.target.value);setReport(null);}}><option value="">Choose learner</option>{students.map(s=><option key={s.id} value={s.id}>{s.admissionNumber} · {s.firstName} {s.lastName}</option>)}</select></label><div className="form-actions"><button className="primary-action" disabled={!studentId||busy} onClick={generate}>{busy?"Preparing…":"Generate progress report"}</button></div></div></section>{report&&<><section className="panel"><p className="eyebrow">NDERE COMPREHENSIVE SCHOOL</p><h2>{report.student.name}</h2><p className="muted">Admission {report.student.admissionNumber} · {report.className} · Academic year {report.academicYear}</p></section>{Object.entries(report.subjects).map(([subject,items])=><section className="panel learners-panel" key={subject}><div className="learners-toolbar"><div><h2>{subject}</h2><p>{items.length} recorded assessment(s)</p></div></div><div className="table-scroll"><table className="learner-table"><thead><tr><th>Assessment</th><th>Type</th><th>Term</th><th>Score</th><th>Achievement</th><th>Teacher comment</th></tr></thead><tbody>{items.map((x,i)=><tr key={i}><td>{x.assessment}</td><td>{x.kind}</td><td>{x.term||"—"}</td><td>{x.score===null?"—":x.score+(x.maxScore===null?"":"/"+x.maxScore)}</td><td>{x.achievement||"—"}</td><td>{x.teacherComment||"—"}</td></tr>)}</tbody></table></div></section>)}</>}</div>;
}



function GuardiansPage({token}){
 const [guardians,setGuardians]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[busy,setBusy]=useState(""),[links,setLinks]=useState({});
 useEffect(()=>{let live=true;fetch(API_BASE+"/api/students/guardians?pageSize=100",{headers:{Authorization:`Bearer ${token}`}}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not load guardian records");return d;}).then(d=>{if(live)setGuardians(d.guardians||[]);}).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[token]);
 async function invite(id){setBusy(id);setError("");try{const r=await fetch(API_BASE+"/api/auth/guardian-invitations",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({guardianId:id})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not create invitation");setLinks(v=>({...v,[id]:d.invite.inviteUrl}));}catch(e){setError(e.message);}finally{setBusy("");}}
 return <div className="module-page"><div className="welcome-row"><div><p className="eyebrow">FAMILY ACCESS MANAGEMENT</p><h1>Parents & guardians</h1><p className="muted">Issue private portal invitations to verified guardian contacts already linked to learners.</p></div><div className="year-pill"><ShieldCheck size={16}/>School-authorised access</div></div>
 {error&&<div className="module-error" role="alert">{error}</div>}
 <section className="panel"><div className="panel-heading"><div><h2>Guardian directory</h2><p>Only guardian contacts attached to the first 50 learner records are shown here.</p></div><span className="progress-label">{guardians.length} contacts</span></div>
 {loading?<p className="empty-state">Loading guardian contacts…</p>:guardians.length===0?<p className="empty-state">No guardian contacts found. Add guardian details when registering learners.</p>:guardians.map(g=><div className="guardian-admin-row" key={g.id}><div className="guardian-avatar">{g.firstName?.[0]}{g.lastName?.[0]}</div><div className="guardian-admin-info"><strong>{g.firstName} {g.lastName}</strong><span>{g.email||"Email required"} · {g.phone}</span><small>Linked learner(s): {g.learners.map(x=>x.firstName+" "+x.lastName).join(", ")}</small></div>{g.hasPortalAccount?<span className="status-pill">Portal active</span>:<button className="primary-action" disabled={!g.email||busy===g.id} onClick={()=>invite(g.id)}>{busy===g.id?"Creating…":"Create invitation"}</button>}
 {links[g.id]&&<div className="invite-link"><strong>One-time invitation created</strong><a href={links[g.id]}>{links[g.id]}</a><span>Share privately with this guardian. The link expires after 48 hours and can only be used once.</span></div>}</div>)}
 </section><div className="privacy-card"><ShieldCheck size={19}/><div><strong>Privacy reminder</strong><p>Confirm the guardian's identity and contact details before sharing an invitation. Never forward an invitation to a group chat.</p></div></div>
 </div>;
}
function GuardianPortal({token,user}){
 const [children,setChildren]=useState([]),[selected,setSelected]=useState(""),[loading,setLoading]=useState(true),[error,setError]=useState("");
 useEffect(()=>{let live=true;fetch(API_BASE+"/api/guardian/children",{headers:{Authorization:`Bearer ${token}`}}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||"Unable to load linked learner records");return d;}).then(d=>{if(live){setChildren(d.children||[]);setSelected(d.children?.[0]?.id||"");}}).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[token]);
 const child=children.find(x=>x.id===selected);
 const money=v=>"KSh "+new Intl.NumberFormat("en-KE",{maximumFractionDigits:2}).format(v||0);
 const date=v=>v?new Date(v).toLocaleDateString("en-KE",{day:"numeric",month:"short",year:"numeric"}):"—";
 return <div className="module-page">
  <div className="welcome-row"><div><p className="eyebrow">FAMILY SELF-SERVICE PORTAL</p><h1>Welcome, {user.firstName}</h1><p className="muted">View information for learners officially linked to your guardian account.</p></div><div className="year-pill"><ShieldCheck size={16}/>Private family access</div></div>
  {error&&<div className="module-error" role="alert">{error}</div>}
  {loading?<section className="panel"><p className="empty-state">Loading your linked learner records…</p></section>:children.length===0?<section className="panel"><div className="empty-state"><Users size={28}/><h2>No learner records linked</h2><p>Please contact the school office to confirm your guardian details. This account cannot search or view unrelated learners.</p></div></section>:<>
   <div className="guardian-layout"><section className="panel guardian-family"><div className="panel-heading"><div><h2>Your children</h2><p>Select a learner to view their school information.</p></div><span className="progress-label">{children.length} linked</span></div>
    {children.map(x=><button key={x.id} className={`guardian-child ${selected===x.id?"selected":""}`} onClick={()=>setSelected(x.id)}><div className="guardian-avatar">{x.name.split(" ").map(n=>n[0]).slice(0,2).join("")}</div><div><strong>{x.name}</strong><span>{x.className||"Class placement pending"} · {x.admissionNumber}</span></div><span className="guardian-arrow">›</span></button>)}
   </section>
   {child&&<section className="guardian-detail"><div className="panel guardian-profile"><p className="eyebrow">LEARNER OVERVIEW</p><h2>{child.name}</h2><p className="muted">{child.className||"Class not assigned"} {child.academicYear?"· "+child.academicYear:""}</p><div className="guardian-metrics"><div><span>Fees charged</span><strong>{money(child.finance.charged)}</strong></div><div><span>Verified paid</span><strong>{money(child.finance.paid)}</strong></div><div><span>Balance</span><strong>{money(child.finance.balance)}</strong></div></div></div>
    <section className="panel"><div className="panel-heading"><div><h2>Attendance</h2><p>Most recent attendance entries.</p></div></div>{child.attendance.length?child.attendance.slice(0,10).map((a,i)=><div className="check-row" key={i}><div className="check-icon"><ClipboardCheck size={17}/></div><div><strong>{date(a.date)}</strong><span>{a.session.replaceAll("_"," ")}</span></div><span className={a.status==="PRESENT"?"status-pill":"pending"}>{a.status}</span></div>):<p className="empty-state">No attendance records are available yet.</p>}</section>
    <section className="panel"><div className="panel-heading"><div><h2>Learning progress</h2><p>Recent assessment feedback shared by the school.</p></div></div>{child.progress.length?child.progress.slice(0,12).map((p,i)=><div className="progress-entry" key={i}><div><strong>{p.subject} · {p.title}</strong><span>{p.term||"Assessment"} · {date(p.date)}</span></div><div className="progress-score">{p.score===null?(p.achievement||"Feedback"):p.score+(p.maxScore!==null?" / "+p.maxScore:"")}</div>{p.teacherComment&&<p>{p.teacherComment}</p>}</div>):<p className="empty-state">No published learning progress is available yet.</p>}</section>
    <section className="panel"><div className="panel-heading"><div><h2>Fee statement</h2><p>Latest transactions. Only verified payments reduce the balance.</p></div></div><div className="statement-list">{child.finance.charges.slice(0,6).map((x,i)=><div className="statement-row" key={"c"+i}><div><strong>{x.description}</strong><span>{x.category} · {date(x.createdAt)}</span></div><b>{money(x.amount)}</b></div>)}{child.finance.payments.slice(0,6).map((x,i)=><div className="statement-row" key={"p"+i}><div><strong>Payment · {x.method}</strong><span>{x.status} · {date(x.createdAt)} · {x.receiptNumber?"Receipt "+x.receiptNumber:(x.providerReference||"No reference")}</span></div><b>{money(x.amount)}</b></div>)}</div></section>
   </section>}</div>
  </>}
  <footer>For corrections or questions about these records, contact the NDERE school office.</footer>
 </div>;
}
function DashboardPage({token,user,onNavigate}){
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState("");
 useEffect(()=>{let cancelled=false;setLoading(true);fetch(API_BASE+"/api/dashboard",{headers:{Authorization:`Bearer ${token}`}}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not load school overview");return d;}).then(d=>{if(!cancelled)setData(d);}).catch(e=>{if(!cancelled)setError(e.message);}).finally(()=>{if(!cancelled)setLoading(false);});return()=>{cancelled=true;};},[token]);
 const money=v=>"KSh "+new Intl.NumberFormat("en-KE",{maximumFractionDigits:0}).format(v||0);
 const metrics=data?[["Enrolled learners",data.summary.learners,"Active learner records",Users,"blue"],["Teaching & support staff",data.summary.staff,"Active staff accounts",GraduationCap,"green"],["Attendance today",data.summary.attendanceMarked+" / "+data.summary.learners,"Learners with a register entry",ClipboardCheck,"gold"],["Confirmed fee collections",money(data.summary.feeCollections),"Verified payments only",Wallet,"violet"]]:[];
 const icons={academicYear:CalendarDays,grades:GraduationCap,streams:Users,subjects:Library,staff:UserRound,learners:Users};
 return <div className="module-page">
  <div className="welcome-row"><div><p className="eyebrow">SCHOOL MANAGEMENT OVERVIEW</p><h1>Good day, {user.firstName}</h1><p className="muted">Your NDERE school operations at a glance.</p></div><div className="year-pill"><CalendarDays size={16}/>Academic year <strong>{data?.academicYear?.name||"Not configured"}</strong></div></div>
  {error&&<div className="module-error" role="alert">{error}</div>}
  {loading?<section className="panel"><p className="empty-state">Loading verified school statistics…</p></section>:data&&<>
   {data.setup.completed<data.setup.total&&<div className="setup-banner"><div className="banner-icon"><CircleAlert size={21}/></div><div><strong>School setup is still in progress</strong><p>{data.setup.completed} of {data.setup.total} foundation steps are complete. Finish the remaining items before full school operations.</p></div><span className="banner-tag">SETUP</span></div>}
   <div className="section-heading"><div><h2>School at a glance</h2><p>Live totals from the school records.</p></div><button className="text-action" onClick={()=>onNavigate("Reports")}>View reports <ArrowUpRight size={15}/></button></div>
   <div className="stats-grid">{metrics.map(([label,value,note,Icon,tone])=><article className="stat-card" key={label}><div className={`stat-icon ${tone}`}><Icon size={20}/></div><p>{label}</p><strong className="stat-value">{value}</strong><span>{note}</span></article>)}</div>
   <div className="content-grid"><section className="panel"><div className="panel-heading"><div><h2>School setup checklist</h2><p>Progress updates automatically as records are configured.</p></div><span className="progress-label">{data.setup.completed} of {data.setup.total}</span></div>
    {data.setup.checks.map(item=>{const Icon=icons[item.key]||ShieldCheck;return <div className="check-row" key={item.key}><div className="check-icon"><Icon size={17}/></div><div><strong>{item.label}</strong><span>{item.done?"Completed":item.target}</span></div><span className={item.done?"status-pill":"pending"}>{item.done?"Done":"Pending"}</span></div>;})}
   </section><section className="panel"><div className="panel-heading"><div><h2>Quick actions</h2><p>Go straight to a school task.</p></div></div>
    {[["Register learner","Students",Users],["Academic setup","Academics",GraduationCap],["Manage staff","Teachers & Staff",UserRound],["Finance register","Finance",Wallet],["Weekly timetable","Timetable",CalendarDays]].map(([label,target,Icon])=><button className="quick-action" key={target} onClick={()=>onNavigate(target)}><Icon size={17}/><span>{label}</span><ArrowUpRight size={15}/></button>)}
    <div className="privacy-card"><ShieldCheck size={19}/><div><strong>Protect learner information</strong><p>Use fictional data in staging. Grant access only to authorised school roles and approved guardians.</p></div></div>
   </section></div>
   <footer>© {new Date().getFullYear()} NDERE Comprehensive School <span>•</span> Live school workspace</footer>
  </>}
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
 useEffect(()=>{if(user?.role==="PARENT")setActive("My Children");},[user]);
 if(checking) return <div className="auth-screen"><div className="auth-loading">Opening secure school workspace…</div></div>;
 if(!session||!user) return <SignIn onSignedIn={data=>{setSession(data.token);setUser(data.user);}}/>;
 const signOut=()=>{sessionStorage.removeItem("ndere_session");setSession("");setUser(null);};
 return <div className="app-shell">
  <aside className={`sidebar ${menuOpen?"sidebar-open":""}`}>
   <div className="brand"><div className="brand-mark"><School size={25}/></div><div><strong>NDERE</strong><span>COMPREHENSIVE SCHOOL</span></div></div>
   <div className="school-switch"><i/>Public School<ChevronDown size={15}/></div>
   <nav>{nav.filter(([label])=>user.role==="PARENT"?label==="My Children":["HEADTEACHER","DEPUTY_HEADTEACHER"].includes(user.role)?label!=="My Children":user.role==="BURSAR"?["Overview","Students","Finance","Reports"].includes(label):["Overview","Attendance","Assessments","Timetable","Learning Resources","Reports"].includes(label)).map(([label,Icon,section])=><div key={label}>{section&&<p className="nav-section">{section}</p>}<button className={`nav-link ${active===label?"active":""}`} onClick={()=>{setActive(label);setMenuOpen(false)}}><Icon size={18}/><span>{label}</span></button></div>)}</nav>
   <div className="sidebar-bottom"><div className="secure-note"><ShieldCheck size={17}/>Secure school workspace</div><button className="profile-mini profile-button" onClick={signOut} title="Sign out"><div className="avatar">{user.firstName?.[0]||"A"}</div><div><strong>{user.firstName} {user.lastName}</strong><span>{user.role?.replaceAll("_"," ")}</span></div><span className="signout-label">Sign out</span></button></div>
  </aside>
  <main className="main-area"><header className="topbar"><button className="icon-button mobile-menu" onClick={()=>setMenuOpen(!menuOpen)} aria-label="Toggle navigation"><Menu/></button><div className="breadcrumb">School workspace <span>/</span><strong>{active}</strong></div><div className="top-actions"><div className="search-box"><Search size={16}/><input placeholder="Search school records..." aria-label="Search school records"/></div><button className="icon-button notification" aria-label="Notifications"><Bell size={19}/><i/></button><div className="top-avatar">{user.firstName?.[0]||"A"}</div></div></header>
   <div className="page-content">{active==="My Children" && user.role==="PARENT" ? <GuardianPortal token={session} user={user}/> : active==="Guardians" && ["HEADTEACHER","DEPUTY_HEADTEACHER"].includes(user.role) ? <GuardiansPage token={session}/> : active==="Students" ? <StudentsPage token={session}/> : active==="Academics" ? <AcademicsPage token={session}/> : active==="Attendance" ? <AttendancePage token={session}/> : active==="Assessments" ? <AssessmentsPage token={session} user={user}/> : active==="Teachers & Staff" ? <StaffPage token={session} user={user}/> : active==="Finance" ? <FinancePage token={session} user={user}/> : active==="Timetable" ? <TimetablePage token={session} user={user}/> : active==="Reports" ? <ReportsPage token={session}/> : <DashboardPage token={session} user={user} onNavigate={setActive}/>}
   </div>
  </main>
 </div>
}
