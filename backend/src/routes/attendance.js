import { Router } from "express";
import { PrismaClient, UserRole, AttendanceStatus, EnrollmentStatus } from "@prisma/client";
import { z } from "zod";
import { requireAuth, allowRoles } from "../middleware/auth.js";
const router=Router(),prisma=new PrismaClient();
const staff=allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD,UserRole.CLASS_TEACHER,UserRole.TEACHER);
router.use(requireAuth);
const dateSchema=z.string().date();
router.get("/",staff,async(req,res,next)=>{try{
 const p=z.object({classStreamId:z.string().min(1),academicYearId:z.string().min(1),date:dateSchema,session:z.string().trim().min(1).max(20).default("FULL_DAY")}).safeParse(req.query);
 if(!p.success)return res.status(400).json({error:"Select a class, academic year and valid date"});
 const d=p.data;
 const [stream,year]=await Promise.all([
  prisma.classStream.findFirst({where:{id:d.classStreamId,grade:{schoolId:req.user.schoolId}},select:{id:true,name:true,grade:{select:{name:true,level:true}}}}),
  prisma.academicYear.findFirst({where:{id:d.academicYearId,schoolId:req.user.schoolId}})
 ]);
 if(!stream||!year)return res.status(404).json({error:"Class or academic year not found"});
 if([UserRole.TEACHER,UserRole.CLASS_TEACHER].includes(req.user.role)){const profile=await prisma.teacherProfile.findUnique({where:{userId:req.user.id}});const [assigned,classTeacher]=profile?await Promise.all([prisma.teacherAssignment.findFirst({where:{teacherProfileId:profile.id,classStreamId:stream.id,academicYearId:year.id}}),prisma.classTeacherAssignment.findFirst({where:{teacherProfileId:profile.id,classStreamId:stream.id,academicYearId:year.id}})]):[null,null];if(!assigned&&!classTeacher)return res.status(403).json({error:"You are not assigned to this class"});}
 const enrollments=await prisma.enrollment.findMany({where:{classStreamId:stream.id,academicYearId:year.id,status:EnrollmentStatus.ACTIVE,student:{schoolId:req.user.schoolId,isActive:true}},orderBy:{student:{lastName:"asc"}},select:{student:{select:{id:true,admissionNumber:true,firstName:true,middleName:true,lastName:true}}}});
 const records=await prisma.attendance.findMany({where:{classStreamId:stream.id,date:new Date(d.date+"T00:00:00.000Z"),session:d.session,student:{schoolId:req.user.schoolId}},select:{studentId:true,status:true}});
 res.json({classStream:stream,date:d.date,session:d.session,learners:enrollments.map(e=>({...e.student,status:records.find(a=>a.studentId===e.student.id)?.status||null}))});
 }catch(e){next(e);}});
router.post("/bulk",allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD,UserRole.CLASS_TEACHER,UserRole.TEACHER),async(req,res,next)=>{try{
 const p=z.object({classStreamId:z.string().min(1),academicYearId:z.string().min(1),date:dateSchema,session:z.string().trim().min(1).max(20).default("FULL_DAY"),records:z.array(z.object({studentId:z.string().min(1),status:z.nativeEnum(AttendanceStatus)})).min(1).max(100)}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Provide a valid class, date and attendance list"});
 const d=p.data,ids=d.records.map(r=>r.studentId);
 if(new Set(ids).size!==ids.length)return res.status(400).json({error:"A learner appears more than once in this attendance submission"});
 const [stream,year,enrollments]=await Promise.all([
  prisma.classStream.findFirst({where:{id:d.classStreamId,grade:{schoolId:req.user.schoolId}},select:{id:true}}),
  prisma.academicYear.findFirst({where:{id:d.academicYearId,schoolId:req.user.schoolId},select:{id:true}}),
  prisma.enrollment.findMany({where:{studentId:{in:ids},classStreamId:d.classStreamId,academicYearId:d.academicYearId,status:EnrollmentStatus.ACTIVE,student:{schoolId:req.user.schoolId,isActive:true}},select:{studentId:true}})
 ]);
 if(!stream||!year)return res.status(404).json({error:"Class or academic year not found"});
 if([UserRole.TEACHER,UserRole.CLASS_TEACHER].includes(req.user.role)){const profile=await prisma.teacherProfile.findUnique({where:{userId:req.user.id}});const [assigned,classTeacher]=profile?await Promise.all([prisma.teacherAssignment.findFirst({where:{teacherProfileId:profile.id,classStreamId:stream.id,academicYearId:year.id}}),prisma.classTeacherAssignment.findFirst({where:{teacherProfileId:profile.id,classStreamId:stream.id,academicYearId:year.id}})]):[null,null];if(!assigned&&!classTeacher)return res.status(403).json({error:"You are not assigned to this class"});}
 if(enrollments.length!==ids.length)return res.status(400).json({error:"Every learner must be actively enrolled in this class and academic year"});
 const date=new Date(d.date+"T00:00:00.000Z");
 await prisma.$transaction(async tx=>{
  for(const record of d.records)await tx.attendance.upsert({
   where:{studentId_date_session:{studentId:record.studentId,date,session:d.session}},
   create:{studentId:record.studentId,classStreamId:d.classStreamId,date,session:d.session,status:record.status},
   update:{classStreamId:d.classStreamId,status:record.status,recordedAt:new Date()}
  });
  await tx.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"CLASS_ATTENDANCE_RECORDED",entityType:"Attendance",entityId:d.classStreamId,details:{date:d.date,session:d.session,count:d.records.length}}});
 });
 res.json({message:"Attendance saved successfully",count:d.records.length,date:d.date});
 }catch(e){next(e);}});
export default router;
