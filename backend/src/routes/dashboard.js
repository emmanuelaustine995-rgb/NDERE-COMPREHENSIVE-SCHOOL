import {Router} from "express";
import {PrismaClient,UserRole,PaymentStatus} from "@prisma/client";
import {requireAuth,allowRoles} from "../middleware/auth.js";
const router=Router(),prisma=new PrismaClient();
router.use(requireAuth,allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER));
router.get("/",async(req,res,next)=>{try{
 const schoolId=req.user.schoolId;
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
  {key:"academicYear",label:"Current academic year",done:Boolean(academicYear),target:"Create and activate the school year"},
  {key:"grades",label:"Grades 1–9",done:grades>=9,target:"Prepare all primary and junior grades"},
  {key:"streams",label:"Class streams",done:streams>0,target:"Add the school's actual class streams"},
  {key:"subjects",label:"Learning areas",done:subjects>0,target:"Configure the learning areas taught"},
  {key:"staff",label:"Staff accounts",done:staff>0,target:"Create authorised teacher and staff accounts"},
  {key:"learners",label:"Learner register",done:learners>0,target:"Register the first learners"}
 ];
 res.json({date:today,summary:{learners,staff,attendanceMarked:Object.values(attendanceCounts).reduce((a,b)=>a+b,0),attendancePresent:attendanceCounts.PRESENT||0,attendanceAbsent:attendanceCounts.ABSENT||0,attendanceLate:attendanceCounts.LATE||0,feeCollections:Number(payments._sum.amount||0),pendingPayments},academicYear,setup:{completed:checks.filter(x=>x.done).length,total:checks.length,checks}});
 }catch(e){next(e);}});
export default router;
