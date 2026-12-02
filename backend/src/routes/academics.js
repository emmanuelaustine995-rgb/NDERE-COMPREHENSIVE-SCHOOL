import {Router} from "express";
import {PrismaClient,UserRole} from "@prisma/client";
import {requireAuth,allowRoles} from "../middleware/auth.js";
const router=Router(),prisma=new PrismaClient();router.use(requireAuth);
router.get("/grades",async(req,res,next)=>{try{const grades=await prisma.grade.findMany({where:{schoolId:req.user.schoolId},orderBy:{level:"asc"},include:{_count:{select:{streams:true}}}});res.json({grades});}catch(e){next(e);}});
router.post("/initialize-grades",allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER),async(req,res,next)=>{try{
 const existing=await prisma.grade.findMany({where:{schoolId:req.user.schoolId},select:{level:true}}),present=new Set(existing.map(g=>g.level)),missing=Array.from({length:9},(_,i)=>i+1).filter(n=>!present.has(n));
 if(missing.length)await prisma.grade.createMany({data:missing.map(level=>({schoolId:req.user.schoolId,level,name:`Grade ${level}`}))});
 await prisma.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"PRIMARY_JUNIOR_GRADES_INITIALIZED",entityType:"Grade",entityId:req.user.schoolId,details:{grades:[1,2,3,4,5,6,7,8,9]}}});
 const grades=await prisma.grade.findMany({where:{schoolId:req.user.schoolId},orderBy:{level:"asc"},include:{_count:{select:{streams:true}}}});
 res.json({message:"Grades 1–9 are ready. Add the school's actual streams next.",grades});
 }catch(e){next(e);}});
export default router;
