import {Router} from "express";
import {z} from "zod";
import {PrismaClient,UserRole} from "@prisma/client";
import {requireAuth,allowRoles} from "../middleware/auth.js";
const router=Router(),prisma=new PrismaClient();router.use(requireAuth);
router.post("/streams",allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER),async(req,res,next)=>{try{
 const parsed=z.object({gradeLevel:z.number().int().min(1).max(9),name:z.string().trim().min(1).max(30)}).safeParse(req.body);
 if(!parsed.success)return res.status(400).json({error:"Enter a valid grade and stream name"});
 const grade=await prisma.grade.findFirst({where:{schoolId:req.user.schoolId,level:parsed.data.gradeLevel}});
 if(!grade)return res.status(404).json({error:"Grade not found. Initialise Grades 1–9 first."});
 const stream=await prisma.classStream.create({data:{gradeId:grade.id,name:parsed.data.name}});
 await prisma.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"CLASS_STREAM_CREATED",entityType:"ClassStream",entityId:stream.id}});
 res.status(201).json({stream:{id:stream.id,name:stream.name,grade:grade.name}});
 }catch(e){if(e.code==="P2002")return res.status(409).json({error:"That stream already exists in this grade"});next(e);}});
router.get("/grades",async(req,res,next)=>{try{const grades=await prisma.grade.findMany({where:{schoolId:req.user.schoolId},orderBy:{level:"asc"},include:{_count:{select:{streams:true}},streams:{select:{id:true,name:true}}}});res.json({grades});}catch(e){next(e);}});
router.post("/initialize-grades",allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER),async(req,res,next)=>{try{
 const existing=await prisma.grade.findMany({where:{schoolId:req.user.schoolId},select:{level:true}}),present=new Set(existing.map(g=>g.level)),missing=Array.from({length:9},(_,i)=>i+1).filter(n=>!present.has(n));
 if(missing.length)await prisma.grade.createMany({data:missing.map(level=>({schoolId:req.user.schoolId,level,name:`Grade ${level}`}))});
 await prisma.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"PRIMARY_JUNIOR_GRADES_INITIALIZED",entityType:"Grade",entityId:req.user.schoolId,details:{grades:[1,2,3,4,5,6,7,8,9]}}});
 const grades=await prisma.grade.findMany({where:{schoolId:req.user.schoolId},orderBy:{level:"asc"},include:{_count:{select:{streams:true}}}});
 res.json({message:"Grades 1–9 are ready. Add the school's actual streams next.",grades});
 }catch(e){next(e);}});

const yearSchema=z.object({name:z.string().trim().min(4).max(30),startDate:z.string().date(),endDate:z.string().date(),isCurrent:z.boolean().optional()});
router.get("/years",async(req,res,next)=>{try{const years=await prisma.academicYear.findMany({where:{schoolId:req.user.schoolId},orderBy:{startDate:"desc"},include:{terms:{orderBy:{startDate:"asc"}}}});res.json({years});}catch(e){next(e);}});
router.post("/years",allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER),async(req,res,next)=>{try{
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
export default router;
