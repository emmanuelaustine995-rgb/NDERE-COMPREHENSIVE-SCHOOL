import { Router } from "express";
import { PrismaClient, UserRole, EnrollmentStatus } from "@prisma/client";
import { z } from "zod";
import { requireAuth, allowRoles } from "../middleware/auth.js";
const router=Router(),prisma=new PrismaClient();
const managers=allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD,UserRole.CLASS_TEACHER);
router.use(requireAuth);
router.get("/",managers,async(req,res,next)=>{try{
 const yearId=String(req.query.academicYearId||"");
 const year=await prisma.academicYear.findFirst({where:{id:yearId,schoolId:req.user.schoolId}});
 if(!year)return res.status(404).json({error:"Academic year not found"});
 const enrollments=await prisma.enrollment.findMany({where:{academicYearId:year.id,student:{schoolId:req.user.schoolId},status:EnrollmentStatus.ACTIVE},orderBy:{student:{lastName:"asc"}},select:{id:true,status:true,enrolledAt:true,student:{select:{id:true,admissionNumber:true,firstName:true,middleName:true,lastName:true}},classStream:{select:{id:true,name:true,grade:{select:{name:true,level:true}}}}}});
 res.json({enrollments});
 }catch(e){next(e);}});
router.post("/",managers,async(req,res,next)=>{try{
 const p=z.object({studentId:z.string().min(1),classStreamId:z.string().min(1),academicYearId:z.string().min(1)}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Select a learner, class stream and academic year"});
 const d=p.data;
 const [student,stream,year]=await Promise.all([
  prisma.student.findFirst({where:{id:d.studentId,schoolId:req.user.schoolId,isActive:true}}),
  prisma.classStream.findFirst({where:{id:d.classStreamId,grade:{schoolId:req.user.schoolId}},include:{grade:true}}),
  prisma.academicYear.findFirst({where:{id:d.academicYearId,schoolId:req.user.schoolId}})
 ]);
 if(!student)return res.status(404).json({error:"Active learner not found in this school"});
 if(!stream||!year)return res.status(404).json({error:"Class stream or academic year not found in this school"});
 const enrollment=await prisma.$transaction(async tx=>{
  const created=await tx.enrollment.create({data:{studentId:student.id,classStreamId:stream.id,academicYearId:year.id}});
  await tx.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"LEARNER_ENROLLED",entityType:"Enrollment",entityId:created.id,details:{studentId:student.id,classStreamId:stream.id,academicYearId:year.id}}});
  return created;
 });
 res.status(201).json({message:"Learner enrolled in class successfully",enrollment});
 }catch(e){if(e.code==="P2002")return res.status(409).json({error:"This learner already has an enrolment for the selected academic year"});next(e);}});
export default router;
