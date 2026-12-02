import { useState } from "react";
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
export default function App(){
 const [active,setActive]=useState("Overview"); const [menuOpen,setMenuOpen]=useState(false);
 return <div className="app-shell">
  <aside className={`sidebar ${menuOpen?"sidebar-open":""}`}>
   <div className="brand"><div className="brand-mark"><School size={25}/></div><div><strong>NDERE</strong><span>COMPREHENSIVE SCHOOL</span></div></div>
   <div className="school-switch"><i/>Public School<ChevronDown size={15}/></div>
   <nav>{nav.map(([label,Icon,section])=><div key={label}>{section&&<p className="nav-section">{section}</p>}<button className={`nav-link ${active===label?"active":""}`} onClick={()=>{setActive(label);setMenuOpen(false)}}><Icon size={18}/><span>{label}</span></button></div>)}</nav>
   <div className="sidebar-bottom"><div className="secure-note"><ShieldCheck size={17}/>Secure school workspace</div><div className="profile-mini"><div className="avatar">A</div><div><strong>School Administrator</strong><span>Initial setup</span></div><ChevronDown size={15}/></div></div>
  </aside>
  <main className="main-area"><header className="topbar"><button className="icon-button mobile-menu" onClick={()=>setMenuOpen(!menuOpen)} aria-label="Toggle navigation"><Menu/></button><div className="breadcrumb">School workspace <span>/</span><strong>{active}</strong></div><div className="top-actions"><div className="search-box"><Search size={16}/><input placeholder="Search school records..." aria-label="Search school records"/></div><button className="icon-button notification" aria-label="Notifications"><Bell size={19}/><i/></button><div className="top-avatar">A</div></div></header>
   <div className="page-content"><div className="welcome-row"><div><p className="eyebrow">SCHOOL MANAGEMENT OVERVIEW</p><h1>Good day, Administrator</h1><p className="muted">Welcome to your NDERE school management workspace.</p></div><div className="year-pill"><CalendarDays size={16}/>Academic year <strong>Not configured</strong></div></div>
    <div className="setup-banner"><div className="banner-icon"><CircleAlert size={21}/></div><div><strong>Foundation setup in progress</strong><p>This is a demonstration dashboard. Configure the official school profile, academic year, classes and authorised users before entering school records.</p></div><span className="banner-tag">SETUP</span></div>
    <div className="section-heading"><div><h2>School at a glance</h2><p>Verified school statistics will appear here once records are connected.</p></div><button className="text-action" onClick={()=>setActive("Reports")}>View reports <ArrowUpRight size={15}/></button></div>
    <div className="stats-grid">{stats.map(([label,value,note,Icon,tone])=><article className="stat-card" key={label}><div className={`stat-icon ${tone}`}><Icon size={20}/></div><p>{label}</p><strong className="stat-value">{value}</strong><span>{note}</span></article>)}</div>
    <div className="content-grid"><section className="panel"><div className="panel-heading"><div><h2>School setup checklist</h2><p>Complete these steps before daily operations begin.</p></div><span className="progress-label">0 of 6</span></div>
     {[[ "School profile","Set the official school name and details",School],["Academic structure","Configure Grades 1–9 and streams",GraduationCap],["Academic calendar","Create academic year and terms",CalendarDays],["Staff accounts","Register authorised teachers and staff",Users],["Learner register","Set up admissions and learner records",FileText],["Finance configuration","Approve fee categories and payment controls",Wallet]].map(([title,desc,Icon])=><div className="check-row" key={title}><div className="check-icon"><Icon size={17}/></div><div><strong>{title}</strong><span>{desc}</span></div><span className="pending">Pending</span></div>)}
    </section><section className="panel"><div className="panel-heading"><div><h2>Quick actions</h2><p>Common administration tasks</p></div></div>{[["School profile",School],["Manage users",Users],["Academic setup",GraduationCap],["Financial settings",Wallet],["Audit records",FileText]].map(([label,Icon])=><button className="quick-action" key={label} onClick={()=>setActive(label)}><Icon size={17}/><span>{label}</span><ArrowUpRight size={15}/></button>)}<div className="privacy-card"><ShieldCheck size={19}/><div><strong>Privacy by design</strong><p>Use fictional data during development. Protect learner information and restrict access by role.</p></div></div></section></div>
    <footer>© {new Date().getFullYear()} NDERE Comprehensive School <span>•</span> Demonstration environment</footer>
   </div>
  </main>
 </div>
}
