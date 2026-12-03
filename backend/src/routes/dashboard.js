import {Router} from "express";
import {PrismaClient,UserRole,PaymentStatus} from "@prisma/client";
import {requireAuth,allowRoles} from "../middleware/auth.js";
import {ensureSchoolSetup} from "../services/schoolSetup.js";
const router=Router(),prisma=new PrismaClient();
router.use(requireAuth,allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD));
router.get("/",async(req,res,next)=>{try{
 const schoolId=req.user.schoolId;
 await ensureSchoolSetup(prisma,schoolId);
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Nairobi",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const date=new Date(today+"T00:00:00.000Z");
 const staffRoles=[UserRole.DEPUTY_HEADTEACHER,UserRole.BURSAR,UserRole.TEACHER,UserRole.CLASS_TEACHER,UserRole.LIBRARIAN,UserRole.STOREKEEPER];
 const [learners,staff,grades,streams,subjects,academicYear,attendance,payments,pendingPayments]=await Promise.all([
  prisma.student.count({where:{schoolId,isActive:true}}),
  prisma.user.count({where:{schoolId,isActive:true,role:{in:staffRoles}}}),
  prisma.grade.count({where:{schoolId}}),
  prisma.classStream.count({where:{grade:{schoolId}}}),
  prisma.subject.count({where:{schoolId}}),
  prisma.academicYear.findFirst({where:{schoolId,isCurrent:true},select:{id:true,name:true,startDate:true,endDate:true}}),
  prisma.attendance.groupBy({by:["status"],where:{date,student:{schoolId}},_count:{_all:true}}),
  prisma.payment.aggregate({where:{status:PaymentStatus.CONFIRMED,student:{schoolId}},_sum:{amount:true}}),
  prisma.payment.count({where:{status:PaymentStatus.PENDING,student:{schoolId}}})
 ]);
 const attendanceCounts=Object.fromEntries(attendance.map(x=>[x.status,x._count._all]));
 const checks=[
  {key:"academicStructure",label:"Academic structure",done:Boolean(academicYear)&&grades>=9&&streams>=9&&subjects>0,target:"Grades 1–9, class groups, CBC learning areas and current year are prepared automatically"},
  {key:"staff",label:"Staff accounts",done:staff>0,target:"Create authorised teacher and staff accounts"},
  {key:"learners",label:"Learner register",done:learners>0,target:"Register the first learners"}
 ];
 res.json({date:today,summary:{learners,staff,attendanceMarked:Object.values(attendanceCounts).reduce((a,b)=>a+b,0),attendancePresent:attendanceCounts.PRESENT||0,attendanceAbsent:attendanceCounts.ABSENT||0,attendanceLate:attendanceCounts.LATE||0,feeCollections:Number(payments._sum.amount||0),pendingPayments},academicYear,setup:{completed:checks.filter(x=>x.done).length,total:checks.length,checks}});
 }catch(e){next(e);}});
export default router;
