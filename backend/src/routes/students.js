import { Router } from "express";
import { PrismaClient, UserRole } from "@prisma/client";
import { z } from "zod";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { ensureSchoolSetup } from "../services/schoolSetup.js";
const router=Router(), prisma=new PrismaClient();
const canManage=allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD,UserRole.CLASS_TEACHER);
const canViewDirectory=allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD,UserRole.BURSAR,UserRole.CLASS_TEACHER,UserRole.TEACHER);
const schema=z.object({
 firstName:z.string().trim().min(1).max(80),
 middleName:z.string().trim().max(80).optional().nullable(),
 lastName:z.string().trim().min(1).max(80),
 classStreamId:z.string().min(1),
 photoData:z.string().max(180000).optional().nullable().refine(v=>!v||/^data:image\/(jpeg|png|webp);base64,/.test(v),"Upload a JPG, PNG or WebP learner photo"),
 photoConsent:z.boolean().optional(),
 guardian:z.object({
  firstName:z.string().trim().min(1).max(80),
  lastName:z.string().trim().min(1).max(80),
  phone:z.string().trim().min(7).max(25),
  relationship:z.string().trim().max(40).optional()
 })
}).superRefine((value,ctx)=>{if(value.photoData&&!value.photoConsent)ctx.addIssue({code:z.ZodIssueCode.custom,path:["photoConsent"],message:"Guardian permission is required before storing a learner photograph"});});
router.use(requireAuth);
router.get("/admission-classes",allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD,UserRole.CLASS_TEACHER),async(req,res,next)=>{try{
 await ensureSchoolSetup(prisma,req.user.schoolId);
 const year=await prisma.academicYear.findFirst({where:{schoolId:req.user.schoolId,isCurrent:true},select:{id:true}});
 let allowedIds=null;
 if(req.user.role===UserRole.CLASS_TEACHER){
  const profile=await prisma.teacherProfile.findUnique({where:{userId:req.user.id}});
  const assigned=profile&&year?await prisma.classTeacherAssignment.findMany({where:{teacherProfileId:profile.id,academicYearId:year.id},select:{classStreamId:true}}):[];
  allowedIds=assigned.map(x=>x.classStreamId);
 }
 const grades=await prisma.grade.findMany({where:{schoolId:req.user.schoolId},orderBy:{level:"asc"},include:{streams:{where:allowedIds?{id:{in:allowedIds}}:{},select:{id:true,name:true}}}});
 res.json({grades:grades.filter(g=>g.streams.length>0).map(g=>({id:g.id,name:g.name,level:g.level,streams:g.streams}))});
 }catch(e){next(e);}});
router.get("/",canViewDirectory,async(req,res,next)=>{try{
 const page=Math.max(1,Math.min(10000,Number.parseInt(req.query.page,10)||1)),pageSize=Math.max(1,Math.min(100,Number.parseInt(req.query.pageSize,10)||20)),search=String(req.query.search||"").trim().slice(0,80),classStreamId=String(req.query.classStreamId||"").trim();
 const where={schoolId:req.user.schoolId,...(classStreamId?{enrollments:{some:{status:"ACTIVE",classStreamId}}}:{}),...(search?{OR:[{admissionNumber:{contains:search,mode:"insensitive"}},{firstName:{contains:search,mode:"insensitive"}},{lastName:{contains:search,mode:"insensitive"}}]}:{})};
 if([UserRole.TEACHER,UserRole.CLASS_TEACHER].includes(req.user.role)){
  const year=await prisma.academicYear.findFirst({where:{schoolId:req.user.schoolId,isCurrent:true},select:{id:true}});
  const profile=await prisma.teacherProfile.findUnique({where:{userId:req.user.id}});
  const [assignments,classTeacherAssignments]=year&&profile?await Promise.all([
   prisma.teacherAssignment.findMany({where:{teacherProfileId:profile.id,academicYearId:year.id},select:{classStreamId:true}}),
   prisma.classTeacherAssignment.findMany({where:{teacherProfileId:profile.id,academicYearId:year.id},select:{classStreamId:true}})
  ]):[[],[]];
  const classIds=[...new Set([...assignments,...classTeacherAssignments].map(x=>x.classStreamId))].filter(id=>!classStreamId||id===classStreamId);
  where.enrollments={some:{status:"ACTIVE",academicYearId:year?.id||"__none__",classStreamId:{in:classIds}}};
 }
 const [students,total]=await Promise.all([prisma.student.findMany({where,orderBy:[{lastName:"asc"},{firstName:"asc"}],skip:(page-1)*pageSize,take:pageSize,select:{id:true,admissionNumber:true,firstName:true,middleName:true,lastName:true,admissionDate:true,isActive:true,photoData:true,guardians:{select:{isPrimary:true,guardian:{select:{id:true,firstName:true,lastName:true,phone:true,email:true,relationship:true,user:{select:{id:true}}}}}},enrollments:{where:{status:"ACTIVE"},take:1,select:{classStream:{select:{id:true,name:true,grade:{select:{name:true,level:true}}}}}}}}),prisma.student.count({where})]);
 res.json({students,pagination:{page,pageSize,total,pages:Math.ceil(total/pageSize)}});
 }catch(e){next(e);}});

router.get("/guardians",allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD),async(req,res,next)=>{try{
 const page=Math.max(1,Number.parseInt(req.query.page,10)||1),pageSize=Math.min(100,Math.max(1,Number.parseInt(req.query.pageSize,10)||50));
 const guardians=await prisma.guardian.findMany({where:{students:{some:{student:{schoolId:req.user.schoolId}}}},orderBy:[{lastName:"asc"},{firstName:"asc"}],skip:(page-1)*pageSize,take:pageSize,include:{user:{select:{id:true}},students:{where:{student:{schoolId:req.user.schoolId}},select:{student:{select:{id:true,firstName:true,lastName:true,admissionNumber:true}}}}}});
 const total=await prisma.guardian.count({where:{students:{some:{student:{schoolId:req.user.schoolId}}}}});
 res.json({guardians:guardians.map(g=>({id:g.id,firstName:g.firstName,lastName:g.lastName,phone:g.phone,email:g.email,relationship:g.relationship,hasPortalAccount:g.user.length>0,learners:g.students.map(x=>x.student)})),pagination:{page,pageSize,total,pages:Math.ceil(total/pageSize)}});
 }catch(e){next(e);}});

router.patch("/guardians/:id",allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD),async(req,res,next)=>{try{
 const p=z.object({email:z.string().trim().email().max(254).transform(v=>v.toLowerCase()).nullable().optional(),phone:z.string().trim().min(7).max(25).optional()}).refine(v=>v.email!==undefined||v.phone!==undefined).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Enter a valid guardian email address or phone number"});
 const guardian=await prisma.guardian.findFirst({where:{id:req.params.id,students:{some:{student:{schoolId:req.user.schoolId}}}}});
 if(!guardian)return res.status(404).json({error:"Guardian not found in this school"});
 const updated=await prisma.guardian.update({where:{id:guardian.id},data:{...(p.data.email!==undefined?{email:p.data.email}:{}),...(p.data.phone?{phone:p.data.phone}:{})},select:{id:true,firstName:true,lastName:true,email:true,phone:true}});
 await prisma.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"GUARDIAN_CONTACT_UPDATED",entityType:"Guardian",entityId:guardian.id}});
 res.json({message:"Guardian contact updated",guardian:updated});
 }catch(e){if(e.code==="P2002")return res.status(409).json({error:"That email address or phone number is already registered"});next(e);}});
router.post("/",canManage,async(req,res,next)=>{try{
 const p=schema.safeParse(req.body);
 if(!p.success)return res.status(400).json({error:p.error.issues[0]?.message||"Enter learner, guardian and class details."});
 const d=p.data;
 const setup=await ensureSchoolSetup(prisma,req.user.schoolId);
 const stream=await prisma.classStream.findFirst({
  where:{id:d.classStreamId,grade:{schoolId:req.user.schoolId}}
 });
 if(req.user.role===UserRole.CLASS_TEACHER){
  const profile=await prisma.teacherProfile.findUnique({where:{userId:req.user.id}});
  const assigned=profile&&await prisma.classTeacherAssignment.findFirst({where:{teacherProfileId:profile.id,classStreamId:d.classStreamId,academicYearId:setup.year.id}});
  if(!assigned)return res.status(403).json({error:"As a class teacher, you can only admit learners into your assigned class."});
 }
 if(!stream)return res.status(404).json({error:"Select a valid class in this school."});
 const student=await prisma.$transaction(async tx=>{
  const year=Number(setup.year.name);
  let sequence=await tx.admissionSequence.upsert({
   where:{schoolId_year:{schoolId:req.user.schoolId,year}},
   create:{schoolId:req.user.schoolId,year,lastNumber:1},
   update:{lastNumber:{increment:1}}
  });
  let admissionNumber=`${String(year).slice(-2)}-${String(sequence.lastNumber).padStart(3,"0")}`;
  // Skip any older manually-entered number if it happens to occupy the sequence.
  while(await tx.student.findFirst({where:{schoolId:req.user.schoolId,admissionNumber},select:{id:true}})){
   sequence=await tx.admissionSequence.update({
    where:{id:sequence.id},data:{lastNumber:{increment:1}}
   });
   admissionNumber=`${String(year).slice(-2)}-${String(sequence.lastNumber).padStart(3,"0")}`;
  }
  const created=await tx.student.create({data:{
   schoolId:req.user.schoolId,admissionNumber,firstName:d.firstName,middleName:d.middleName||null,lastName:d.lastName,photoData:d.photoData||null,photoConsentAt:d.photoData?new Date():null
  }});
  await tx.enrollment.create({data:{
   studentId:created.id,classStreamId:stream.id,academicYearId:setup.year.id
  }});
  if(d.guardian){
   const guardian=await tx.guardian.create({data:{
    firstName:d.guardian.firstName,lastName:d.guardian.lastName,
    phone:d.guardian.phone,relationship:d.guardian.relationship||"Parent"
   }});
   await tx.studentGuardian.create({data:{studentId:created.id,guardianId:guardian.id,isPrimary:true}});
  }
  await tx.auditLog.create({data:{
   schoolId:req.user.schoolId,userId:req.user.id,action:"LEARNER_ADMITTED_AND_ENROLLED",
   entityType:"Student",entityId:created.id,
   details:{classStreamId:stream.id,academicYearId:setup.year.id,admissionNumber}
  }});
  return tx.student.findUnique({where:{id:created.id},select:{
   id:true,admissionNumber:true,firstName:true,middleName:true,lastName:true,admissionDate:true
  }});
 });
 res.status(201).json({message:"Learner registered and enrolled successfully",student});
 }catch(e){if(e.code==="P2002")return res.status(409).json({error:"A duplicate admission number was prevented. Please submit again."});next(e);}});

router.delete("/:id",canManage,async(req,res,next)=>{try{
 const student=await prisma.student.findFirst({where:{id:req.params.id,schoolId:req.user.schoolId},include:{enrollments:{where:{status:"ACTIVE"},include:{academicYear:true,classStream:true}}}});
 if(!student)return res.status(404).json({error:"Learner not found in this school."});
 const currentYear=await prisma.academicYear.findFirst({where:{schoolId:req.user.schoolId,isCurrent:true},select:{id:true}});
 const activeEnrollment=student.enrollments.find(e=>e.academicYearId===currentYear?.id)||student.enrollments[0];
 if(req.user.role===UserRole.CLASS_TEACHER){
  const profile=await prisma.teacherProfile.findUnique({where:{userId:req.user.id}});
  const assigned=profile&&activeEnrollment?await prisma.classTeacherAssignment.findFirst({where:{teacherProfileId:profile.id,classStreamId:activeEnrollment.classStreamId,academicYearId:activeEnrollment.academicYearId}}):null;
  if(!assigned)return res.status(403).json({error:"You can only delete learners from your own assigned class."});
 }
 await prisma.$transaction(async tx=>{
  await tx.enrollment.updateMany({where:{studentId:student.id,status:"ACTIVE"},data:{status:"WITHDRAWN"}});
  await tx.student.update({where:{id:student.id},data:{isActive:false}});
  await tx.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"LEARNER_REMOVED_FROM_ACTIVE_REGISTER",entityType:"Student",entityId:student.id,details:{admissionNumber:student.admissionNumber,classStreamId:activeEnrollment?.classStreamId||null}}});
 });
 res.json({message:"Learner removed from the active class register. Admission and historical records have been retained."});
 }catch(e){next(e);}});

export default router;
