import {Router} from "express";
import {z} from "zod";
import {PrismaClient,UserRole} from "@prisma/client";
import {requireAuth,allowRoles} from "../middleware/auth.js";
import { ensureSchoolSetup, learningAreasForGrade } from "../services/schoolSetup.js";
import { sendSchoolNotifications } from "../services/notifications.js";
const router=Router(),prisma=new PrismaClient();router.use(requireAuth);
router.post("/streams",allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD),async(req,res,next)=>{try{
 const parsed=z.object({gradeLevel:z.number().int().min(-2).max(9),name:z.string().trim().min(1).max(30)}).safeParse(req.body);
 if(!parsed.success)return res.status(400).json({error:"Enter a valid grade and stream name"});
 const grade=await prisma.grade.findFirst({where:{schoolId:req.user.schoolId,level:parsed.data.gradeLevel}});
 if(!grade)return res.status(404).json({error:"Grade not found. Initialise school levels first."});
 const stream=await prisma.classStream.create({data:{gradeId:grade.id,name:parsed.data.name}});
 await prisma.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"CLASS_STREAM_CREATED",entityType:"ClassStream",entityId:stream.id}});
 res.status(201).json({stream:{id:stream.id,name:stream.name,grade:grade.name}});
 }catch(e){if(e.code==="P2002")return res.status(409).json({error:"That stream already exists in this grade"});next(e);}});
router.get("/grades",async(req,res,next)=>{try{await ensureSchoolSetup(prisma,req.user.schoolId);const grades=await prisma.grade.findMany({where:{schoolId:req.user.schoolId},orderBy:{level:"asc"},include:{_count:{select:{streams:true}},streams:{select:{id:true,name:true}}}});res.json({grades});}catch(e){next(e);}});
router.post("/initialize-grades",allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD),async(req,res,next)=>{try{
 const levels=[-2,-1,0,1,2,3,4,5,6,7,8,9],names={[-2]:"Playgroup",[-1]:"PP1",[0]:"PP2"},existing=await prisma.grade.findMany({where:{schoolId:req.user.schoolId},select:{level:true}}),present=new Set(existing.map(g=>g.level)),missing=levels.filter(n=>!present.has(n));
 if(missing.length)await prisma.grade.createMany({data:missing.map(level=>({schoolId:req.user.schoolId,level,name:names[level]||`Grade ${level}`}))});
 await prisma.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"PRIMARY_JUNIOR_GRADES_INITIALIZED",entityType:"Grade",entityId:req.user.schoolId,details:{grades:[1,2,3,4,5,6,7,8,9]}}});
 const grades=await prisma.grade.findMany({where:{schoolId:req.user.schoolId},orderBy:{level:"asc"},include:{_count:{select:{streams:true}}}});
 res.json({message:"Playgroup, PP1, PP2 and Grades 1–9 are ready. Add the school's actual streams next.",grades});
 }catch(e){next(e);}});

const yearSchema=z.object({name:z.string().trim().min(4).max(30),startDate:z.string().date(),endDate:z.string().date(),isCurrent:z.boolean().optional()});
router.get("/years",async(req,res,next)=>{try{await ensureSchoolSetup(prisma,req.user.schoolId);const years=await prisma.academicYear.findMany({where:{schoolId:req.user.schoolId},orderBy:{startDate:"desc"},include:{terms:{orderBy:{startDate:"asc"}}}});res.json({years});}catch(e){next(e);}});
router.post("/years",allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD),async(req,res,next)=>{try{
 const p=yearSchema.safeParse(req.body);if(!p.success)return res.status(400).json({error:"Enter a valid academic year and date range"});
 const d=p.data,start=new Date(d.startDate+"T00:00:00.000Z"),end=new Date(d.endDate+"T00:00:00.000Z");
 if(end<=start)return res.status(400).json({error:"The end date must be after the start date"});
 const year=await prisma.$transaction(async tx=>{
  if(d.isCurrent)await tx.academicYear.updateMany({where:{schoolId:req.user.schoolId,isCurrent:true},data:{isCurrent:false}});
  const created=await tx.academicYear.create({data:{schoolId:req.user.schoolId,name:d.name,startDate:start,endDate:end,isCurrent:Boolean(d.isCurrent)}});
  await tx.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"ACADEMIC_YEAR_CREATED",entityType:"AcademicYear",entityId:created.id}});
  return created;
 });
 res.status(201).json({year});
 }catch(e){if(e.code==="P2002")return res.status(409).json({error:"That academic year already exists"});next(e);}});

const managerRoles=allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD);
const teachingRoles=allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD,UserRole.CLASS_TEACHER,UserRole.TEACHER);
router.get("/subjects",async(req,res,next)=>{try{
 await ensureSchoolSetup(prisma,req.user.schoolId);
 const level=Number(req.query.gradeLevel);
 const allowed=Number.isInteger(level)&&level>=1&&level<=9?learningAreasForGrade(level):null;
 const subjects=await prisma.subject.findMany({where:{schoolId:req.user.schoolId,...(allowed?{OR:[{name:{in:allowed}},{isCustom:true}]}:{})},orderBy:{name:"asc"}});
 res.json({subjects});
 }catch(e){next(e);}});
router.post("/subjects",managerRoles,async(req,res,next)=>{try{
 const p=z.object({name:z.string().trim().min(2).max(100),code:z.string().trim().max(20).optional()}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Enter a subject name and optional code"});
 const subject=await prisma.subject.create({data:{schoolId:req.user.schoolId,name:p.data.name,code:p.data.code||null,isCustom:true}});
 await prisma.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"SUBJECT_CREATED",entityType:"Subject",entityId:subject.id}});
 res.status(201).json({subject});
 }catch(e){if(e.code==="P2002")return res.status(409).json({error:"That subject already exists"});next(e);}});
router.post("/terms",managerRoles,async(req,res,next)=>{try{
 const p=z.object({academicYearId:z.string().min(1),name:z.string().trim().min(2).max(30),startDate:z.string().date(),endDate:z.string().date()}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Enter valid term details"});
 const d=p.data,start=new Date(d.startDate+"T00:00:00.000Z"),end=new Date(d.endDate+"T00:00:00.000Z");
 const year=await prisma.academicYear.findFirst({where:{id:d.academicYearId,schoolId:req.user.schoolId}});
 if(!year)return res.status(404).json({error:"Academic year not found"});
 if(start<year.startDate||end>year.endDate||end<=start)return res.status(400).json({error:"Term dates must fall within the selected academic year"});
 const term=await prisma.term.create({data:{academicYearId:year.id,name:d.name,startDate:start,endDate:end}});
 await prisma.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"ACADEMIC_TERM_CREATED",entityType:"Term",entityId:term.id}});
 res.status(201).json({term});
 }catch(e){if(e.code==="P2002")return res.status(409).json({error:"That term already exists in this academic year"});next(e);}});
router.get("/assessments",teachingRoles,async(req,res,next)=>{try{
 const where={classStream:{grade:{schoolId:req.user.schoolId}}};
 if([UserRole.TEACHER,UserRole.CLASS_TEACHER,UserRole.HOD].includes(req.user.role)){const profile=await prisma.teacherProfile.findUnique({where:{userId:req.user.id}});const assignments=profile?await prisma.teacherAssignment.findMany({where:{teacherProfileId:profile.id},select:{classStreamId:true,subjectId:true,academicYearId:true}}):[];where.OR=assignments.map(x=>({classStreamId:x.classStreamId,subjectId:x.subjectId,academicYearId:x.academicYearId}));}
 const assessments=await prisma.assessment.findMany({where,orderBy:{assessmentDate:"desc"},take:100,include:{subject:{select:{name:true,code:true}},classStream:{select:{name:true,grade:{select:{name:true}}}},academicYear:{select:{name:true}},term:{select:{name:true}},_count:{select:{results:true}}}});
 res.json({assessments});
 }catch(e){next(e);}});
router.post("/assessments",teachingRoles,async(req,res,next)=>{try{
 const p=z.object({title:z.string().trim().min(2).max(120),kind:z.enum(["FORMATIVE","SUMMATIVE","PROJECT","OBSERVATION"]),maxScore:z.number().positive().max(100000).optional(),assessmentDate:z.string().date(),classStreamId:z.string().min(1),subjectId:z.string().min(1),academicYearId:z.string().min(1),termId:z.string().min(1).optional()}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Check the assessment details and score limit"});
 const d=p.data;
 const [stream,subject,year,term,profile]=await Promise.all([
  prisma.classStream.findFirst({where:{id:d.classStreamId,grade:{schoolId:req.user.schoolId}}}),
  prisma.subject.findFirst({where:{id:d.subjectId,schoolId:req.user.schoolId}}),
  prisma.academicYear.findFirst({where:{id:d.academicYearId,schoolId:req.user.schoolId}}),
  d.termId?prisma.term.findFirst({where:{id:d.termId,academicYear:{schoolId:req.user.schoolId,id:d.academicYearId}}}):Promise.resolve(null),
  prisma.teacherProfile.findUnique({where:{userId:req.user.id}})
 ]);
 if(!stream||!subject||!year||(d.termId&&!term))return res.status(404).json({error:"The selected class, subject, year or term is not available in this school"});
 if([UserRole.TEACHER,UserRole.CLASS_TEACHER].includes(req.user.role)){
  const assigned=profile&&await prisma.teacherAssignment.findFirst({where:{teacherProfileId:profile.id,classStreamId:stream.id,subjectId:subject.id,academicYearId:year.id}});
  if(!assigned)return res.status(403).json({error:"You are not assigned to teach this subject in this class"});
 }
 const assessment=await prisma.assessment.create({data:{title:d.title,kind:d.kind,maxScore:d.maxScore??null,assessmentDate:new Date(d.assessmentDate+"T00:00:00.000Z"),classStreamId:stream.id,subjectId:subject.id,academicYearId:year.id,termId:d.termId||null,createdById:req.user.id,submittedAt:[UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER].includes(req.user.role)?new Date():null}});
 await prisma.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"CBC_ASSESSMENT_CREATED",entityType:"Assessment",entityId:assessment.id}});
 res.status(201).json({assessment});
 }catch(e){next(e);}});
router.get("/assessments/:id/results",teachingRoles,async(req,res,next)=>{try{
 const assessment=await prisma.assessment.findFirst({where:{id:req.params.id,classStream:{grade:{schoolId:req.user.schoolId}}},include:{results:{include:{student:{select:{id:true,admissionNumber:true,firstName:true,lastName:true}}}},classStream:{select:{id:true,name:true}}}});
 if(!assessment)return res.status(404).json({error:"Assessment not found"});
 if([UserRole.TEACHER,UserRole.CLASS_TEACHER].includes(req.user.role)){const profile=await prisma.teacherProfile.findUnique({where:{userId:req.user.id}});const assigned=profile&&await prisma.teacherAssignment.findFirst({where:{teacherProfileId:profile.id,classStreamId:assessment.classStreamId,subjectId:assessment.subjectId,academicYearId:assessment.academicYearId}});if(!assigned)return res.status(403).json({error:"You are not assigned to this assessment"});}
 const enrollments=await prisma.enrollment.findMany({where:{classStreamId:assessment.classStreamId,academicYearId:assessment.academicYearId,status:"ACTIVE",student:{schoolId:req.user.schoolId,isActive:true}},orderBy:{student:{lastName:"asc"}},select:{student:{select:{id:true,admissionNumber:true,firstName:true,lastName:true}}}});
 const resultByStudent=new Map(assessment.results.map(r=>[r.studentId,r]));
 const learners=enrollments.map(x=>({...x.student,result:resultByStudent.get(x.student.id)||null}));
 res.json({assessment:{id:assessment.id,title:assessment.title,kind:assessment.kind,maxScore:assessment.maxScore===null?null:Number(assessment.maxScore),publishedAt:assessment.publishedAt,classStream:assessment.classStream},learners});
 }catch(e){next(e);}});
router.post("/assessments/:id/results",teachingRoles,async(req,res,next)=>{try{
 const p=z.object({results:z.array(z.object({studentId:z.string().min(1),score:z.number().min(0).optional(),achievement:z.string().trim().max(80).optional(),teacherComment:z.string().trim().max(500).optional()}).refine(r=>r.score!==undefined||Boolean(r.achievement?.trim())||Boolean(r.teacherComment?.trim()),{message:"Enter a score, achievement or teacher comment for each learner"})).min(1).max(100)}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Enter valid learner results"});
 const assessment=await prisma.assessment.findFirst({where:{id:req.params.id,classStream:{grade:{schoolId:req.user.schoolId}}}});
 if(!assessment)return res.status(404).json({error:"Assessment not found"});
 if(assessment.publishedAt)return res.status(409).json({error:"This assessment has been published and is locked. Ask the headteacher to review it."});
 if([UserRole.TEACHER,UserRole.CLASS_TEACHER].includes(req.user.role)){const profile=await prisma.teacherProfile.findUnique({where:{userId:req.user.id}});const assigned=profile&&await prisma.teacherAssignment.findFirst({where:{teacherProfileId:profile.id,classStreamId:assessment.classStreamId,subjectId:assessment.subjectId,academicYearId:assessment.academicYearId}});if(!assigned)return res.status(403).json({error:"You are not assigned to this assessment"});}
 if(assessment.maxScore!==null&&p.data.results.some(r=>r.score!==undefined&&r.score>Number(assessment.maxScore)))return res.status(400).json({error:"A score cannot exceed the assessment maximum"});
 const ids=p.data.results.map(r=>r.studentId);
 if(new Set(ids).size!==ids.length)return res.status(400).json({error:"A learner appears more than once"});
 const enrolled=await prisma.enrollment.findMany({where:{studentId:{in:ids},classStreamId:assessment.classStreamId,academicYearId:assessment.academicYearId,status:"ACTIVE",student:{schoolId:req.user.schoolId}},select:{studentId:true}});
 if(enrolled.length!==ids.length)return res.status(400).json({error:"Every learner must be actively enrolled in this class and year"});
 await prisma.$transaction(async tx=>{
  for(const r of p.data.results)await tx.assessmentResult.upsert({
   where:{assessmentId_studentId:{assessmentId:assessment.id,studentId:r.studentId}},
   create:{assessmentId:assessment.id,studentId:r.studentId,score:r.score??null,achievement:r.achievement||null,teacherComment:r.teacherComment||null},
   update:{score:r.score??null,achievement:r.achievement||null,teacherComment:r.teacherComment||null}
  });
  await tx.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"CBC_ASSESSMENT_RESULTS_SAVED",entityType:"Assessment",entityId:assessment.id,details:{count:p.data.results.length}}});
 });
 res.json({message:"Assessment results saved",count:p.data.results.length});
 }catch(e){next(e);}});

router.post("/assessments/:id/submit",teachingRoles,async(req,res,next)=>{try{
 const assessment=await prisma.assessment.findFirst({where:{id:req.params.id,classStream:{grade:{schoolId:req.user.schoolId}}}});
 if(!assessment)return res.status(404).json({error:"Assessment not found"});
 if(assessment.publishedAt)return res.status(409).json({error:"This assessment is already published and locked"});
 if(assessment.submittedAt)return res.status(409).json({error:"This assessment has already been submitted for review"});
 if(![UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER].includes(req.user.role)){
  if(assessment.createdById!==req.user.id)return res.status(403).json({error:"Only the teacher who created this assessment can submit it"});
  const profile=await prisma.teacherProfile.findUnique({where:{userId:req.user.id}});
  const assigned=profile&&await prisma.teacherAssignment.findFirst({where:{teacherProfileId:profile.id,classStreamId:assessment.classStreamId,subjectId:assessment.subjectId,academicYearId:assessment.academicYearId}});
  if(!assigned)return res.status(403).json({error:"You are not assigned to this subject in this class"});
 }
 const enrolledCount=await prisma.enrollment.count({where:{classStreamId:assessment.classStreamId,academicYearId:assessment.academicYearId,status:"ACTIVE",student:{schoolId:req.user.schoolId,isActive:true}}});
 const resultCount=await prisma.assessmentResult.count({where:{assessmentId:assessment.id}});
 if(!enrolledCount||resultCount!==enrolledCount)return res.status(400).json({error:`Complete results for every active learner before submitting (${resultCount}/${enrolledCount} entered)`});
 const submittedAt=new Date();
 const updated=await prisma.assessment.update({where:{id:assessment.id},data:{submittedAt}});
 await prisma.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"CBC_ASSESSMENT_SUBMITTED",entityType:"Assessment",entityId:assessment.id,details:{submittedAt:submittedAt.toISOString(),resultCount}}});
 res.json({message:"Assessment submitted to school leadership and class reporting.",assessment:{id:updated.id,submittedAt:updated.submittedAt}});
 }catch(e){next(e);}});
router.post("/assessments/:id/publish",allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD),async(req,res,next)=>{try{
 const assessment=await prisma.assessment.findFirst({where:{id:req.params.id,classStream:{grade:{schoolId:req.user.schoolId}}},include:{_count:{select:{results:true}}}});
 if(!assessment)return res.status(404).json({error:"Assessment not found"});
 if(assessment.publishedAt)return res.status(409).json({error:"This assessment is already published"});
 if(!assessment.submittedAt)return res.status(409).json({error:"The subject teacher must submit this assessment before leadership can publish it."});
 const enrolledCount=await prisma.enrollment.count({where:{classStreamId:assessment.classStreamId,academicYearId:assessment.academicYearId,status:"ACTIVE",student:{schoolId:req.user.schoolId,isActive:true}}});
 if(enrolledCount===0||assessment._count.results!==enrolledCount)return res.status(400).json({error:`Complete results for all active learners before publishing (${assessment._count.results}/${enrolledCount} entered)`});
 const publishedAt=new Date();
 const updated=await prisma.assessment.update({where:{id:assessment.id},data:{publishedAt}});
 await prisma.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"CBC_ASSESSMENT_PUBLISHED",entityType:"Assessment",entityId:assessment.id,details:{publishedAt:publishedAt.toISOString(),resultCount:assessment._count.results}}});
 const links=await prisma.studentGuardian.findMany({where:{student:{schoolId:req.user.schoolId,enrollments:{some:{classStreamId:assessment.classStreamId,academicYearId:assessment.academicYearId,status:"ACTIVE"}}}},select:{guardian:{select:{phone:true}}}});
 const phones=links.map(x=>x.guardian.phone);
 const classInfo=await prisma.classStream.findUnique({where:{id:assessment.classStreamId},include:{grade:{select:{name:true}}}});
 const subject=await prisma.subject.findUnique({where:{id:assessment.subjectId},select:{name:true}});
 const portal=process.env.FRONTEND_URL||"https://ndere-school-web.onrender.com";
 void sendSchoolNotifications(phones,"NDERE COMPREHENSIVE SCHOOL: Assessment results for "+(classInfo?.grade.name||"your class")+" "+(classInfo?.name||"")+" in "+(subject?.name||"a learning area")+" have been published. Sign in to the parent portal: "+portal);
 res.json({message:"Assessment published. SMS and WhatsApp notifications are being sent to linked guardians where configured.",assessment:{id:updated.id,publishedAt:updated.publishedAt}});
 }catch(e){next(e);}});
export default router;
