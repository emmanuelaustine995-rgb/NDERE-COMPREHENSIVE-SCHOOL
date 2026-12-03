import {Router} from "express";
import {PrismaClient,UserRole} from "@prisma/client";
import {z} from "zod";
import {requireAuth,allowRoles} from "../middleware/auth.js";
const router=Router(),prisma=new PrismaClient();router.use(requireAuth);
const managers=allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD);
const teaching=allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD,UserRole.CLASS_TEACHER,UserRole.TEACHER);
router.get("/",teaching,async(req,res,next)=>{try{
 const {classStreamId,academicYearId}=req.query;
 const where={classStream:{grade:{schoolId:req.user.schoolId}}};
 if(classStreamId)where.classStreamId=String(classStreamId);
 if(academicYearId)where.academicYearId=String(academicYearId);
 else where.academicYear={schoolId:req.user.schoolId};
 if([UserRole.TEACHER,UserRole.CLASS_TEACHER].includes(req.user.role)){
  const profile=await prisma.teacherProfile.findUnique({where:{userId:req.user.id}});
  const yearFilter=academicYearId?{academicYearId:String(academicYearId)}:{academicYear:{schoolId:req.user.schoolId,isCurrent:true}};
  const [assignments,classTeacherAssignments]=profile?await Promise.all([
   prisma.teacherAssignment.findMany({where:{teacherProfileId:profile.id,...yearFilter},select:{classStreamId:true}}),
   prisma.classTeacherAssignment.findMany({where:{teacherProfileId:profile.id,...yearFilter},select:{classStreamId:true}})
  ]):[[],[]];
  const allowedIds=[...new Set([...assignments,...classTeacherAssignments].map(x=>x.classStreamId))];
  if(classStreamId&&!allowedIds.includes(String(classStreamId)))return res.status(403).json({error:"You are not assigned to this class timetable"});
  where.classStreamId={in:allowedIds};
 }
 const entries=await prisma.timetableEntry.findMany({where,orderBy:[{dayOfWeek:"asc"},{startTime:"asc"}],include:{subject:{select:{name:true,code:true}},classStream:{select:{name:true,grade:{select:{name:true}}}},teacherProfile:{select:{user:{select:{firstName:true,lastName:true}}}},academicYear:{select:{name:true}}}});
 res.json({entries});
 }catch(e){next(e);}});
router.post("/",managers,async(req,res,next)=>{try{
 const p=z.object({classStreamId:z.string().min(1),subjectId:z.string().min(1),teacherProfileId:z.string().min(1).optional(),academicYearId:z.string().min(1),dayOfWeek:z.number().int().min(1).max(5),startTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),endTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),room:z.string().trim().max(40).optional()}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Enter valid timetable details"});
 const d=p.data;if(d.endTime<=d.startTime)return res.status(400).json({error:"End time must be after start time"});
 const [stream,subject,year,teacher]=await Promise.all([
  prisma.classStream.findFirst({where:{id:d.classStreamId,grade:{schoolId:req.user.schoolId}}}),
  prisma.subject.findFirst({where:{id:d.subjectId,schoolId:req.user.schoolId}}),
  prisma.academicYear.findFirst({where:{id:d.academicYearId,schoolId:req.user.schoolId}}),
  d.teacherProfileId?prisma.teacherProfile.findFirst({where:{id:d.teacherProfileId,user:{schoolId:req.user.schoolId}}}):Promise.resolve(null)
 ]);
 if(!stream||!subject||!year||(d.teacherProfileId&&!teacher))return res.status(404).json({error:"One or more selected school records could not be found"});
 const overlap=await prisma.timetableEntry.findFirst({where:{academicYearId:year.id,dayOfWeek:d.dayOfWeek,startTime:{lt:d.endTime},endTime:{gt:d.startTime},OR:[{classStreamId:stream.id},...(teacher?[{teacherProfileId:teacher.id}]:[])]}});
 if(overlap)return res.status(409).json({error:"This class or teacher already has a lesson in that time slot"});
 const entry=await prisma.timetableEntry.create({data:{...d,teacherProfileId:teacher?.id||null,room:d.room||null}});
 await prisma.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"TIMETABLE_ENTRY_CREATED",entityType:"TimetableEntry",entityId:entry.id}});
 res.status(201).json({entry});
 }catch(e){next(e);}});
router.get("/report/:studentId",teaching,async(req,res,next)=>{try{
 const {studentId}=req.params,yearId=String(req.query.academicYearId||""),termId=String(req.query.termId||"");
 const student=await prisma.student.findFirst({where:{id:studentId,schoolId:req.user.schoolId},include:{enrollments:{where:yearId?{academicYearId:yearId}:{status:"ACTIVE"},orderBy:{enrolledAt:"desc"},take:1,include:{classStream:{include:{grade:true}},academicYear:true}}}});
 if(!student)return res.status(404).json({error:"Learner not found"});
 const enrollment=student.enrollments[0];
 if(!enrollment)return res.status(404).json({error:"No matching class enrolment found"});
 let assignedSubjectIds=null;
 if([UserRole.TEACHER,UserRole.CLASS_TEACHER].includes(req.user.role)){
  const profile=await prisma.teacherProfile.findUnique({where:{userId:req.user.id}});
  const [assignments,classTeacher]=profile?await Promise.all([
   prisma.teacherAssignment.findMany({where:{teacherProfileId:profile.id,classStreamId:enrollment.classStreamId,academicYearId:enrollment.academicYearId},select:{subjectId:true}}),
   prisma.classTeacherAssignment.findFirst({where:{teacherProfileId:profile.id,classStreamId:enrollment.classStreamId,academicYearId:enrollment.academicYearId},select:{id:true}})
  ]):[[],null];
  if(classTeacher){assignedSubjectIds=null;}
  else {
   assignedSubjectIds=[...new Set(assignments.map(x=>x.subjectId))];
   if(!assignedSubjectIds.length)return res.status(403).json({error:"You are not assigned to this learner's current class"});
  }
 }
 const results=await prisma.assessmentResult.findMany({where:{studentId,assessment:{academicYearId:enrollment.academicYearId,classStreamId:enrollment.classStreamId,publishedAt:{not:null},...(termId?{termId}:{}),...(assignedSubjectIds?{subjectId:{in:assignedSubjectIds}}:{})}},include:{assessment:{include:{subject:{select:{name:true}},term:{select:{name:true}}}}},orderBy:{assessment:{assessmentDate:"asc"}}});
 const grouped={};for(const r of results){const k=r.assessment.subject.name;(grouped[k]??=[]).push({assessment:r.assessment.title,kind:r.assessment.kind,date:r.assessment.assessmentDate,score:r.score===null?null:Number(r.score),maxScore:r.assessment.maxScore===null?null:Number(r.assessment.maxScore),achievement:r.achievement,teacherComment:r.teacherComment,term:r.assessment.term?.name||null});}
 res.json({report:{student:{admissionNumber:student.admissionNumber,name:[student.firstName,student.middleName,student.lastName].filter(Boolean).join(" ")},className:enrollment.classStream.grade.name+" "+enrollment.classStream.name,academicYear:enrollment.academicYear.name,subjects:grouped}});
 }catch(e){next(e);}});
export default router;
