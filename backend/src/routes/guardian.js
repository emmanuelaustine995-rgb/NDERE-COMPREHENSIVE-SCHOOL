import {Router} from "express";
import {PrismaClient,UserRole,PaymentStatus} from "@prisma/client";
import {requireAuth,allowRoles} from "../middleware/auth.js";
import { learningAreasForGrade } from "../services/schoolSetup.js";
const router=Router(),prisma=new PrismaClient();
router.use(requireAuth,allowRoles(UserRole.PARENT));
router.get("/children",async(req,res,next)=>{try{
 const account=await prisma.user.findFirst({where:{id:req.user.id,schoolId:req.user.schoolId,isActive:true,role:UserRole.PARENT,guardianId:{not:null}},select:{guardianId:true}});
 if(!account?.guardianId)return res.status(403).json({error:"This account is not linked to an authorised guardian record. Contact the school office."});
 const links=await prisma.studentGuardian.findMany({
  where:{guardianId:account.guardianId,student:{schoolId:req.user.schoolId,isActive:true}},
  orderBy:{isPrimary:"desc"},
  include:{student:{
   select:{
    id:true,admissionNumber:true,firstName:true,middleName:true,lastName:true,
    enrollments:{where:{status:"ACTIVE",academicYear:{isCurrent:true}},take:1,include:{classStream:{include:{grade:{select:{name:true,level:true}}}},academicYear:{select:{name:true}}}},
    attendance:{orderBy:{date:"desc"},take:20,select:{date:true,session:true,status:true}},
    assessmentResults:{where:{assessment:{publishedAt:{not:null}}},orderBy:{assessment:{assessmentDate:"desc"}},take:30,select:{score:true,achievement:true,teacherComment:true,assessment:{select:{title:true,kind:true,assessmentDate:true,maxScore:true,subject:{select:{name:true}},term:{select:{name:true}}}}}},
    feeCharges:{orderBy:{createdAt:"desc"},take:10,select:{description:true,category:true,amount:true,academicYear:true,createdAt:true}},
    payments:{orderBy:{createdAt:"desc"},take:10,select:{id:true,amount:true,method:true,status:true,providerReference:true,receiptNumber:true,receiptIssuedAt:true,createdAt:true,receivedAt:true}}
   }
  }}
 });
 const ids=links.map(x=>x.student.id);
 const releasedReports=ids.length?await prisma.learnerReport.findMany({where:{studentId:{in:ids},status:"RELEASED"},include:{term:{select:{name:true}},academicYear:{select:{name:true}},classStream:{include:{grade:{select:{name:true,level:true}}}}},orderBy:{releasedAt:"desc"}}):[];
 const reportResults=releasedReports.length?await prisma.assessmentResult.findMany({where:{studentId:{in:ids},assessment:{submittedAt:{not:null},OR:releasedReports.map(r=>({classStreamId:r.classStreamId,academicYearId:r.academicYearId,termId:r.termId}))}},include:{assessment:{include:{subject:{select:{name:true}},term:{select:{name:true}},createdBy:{select:{firstName:true,lastName:true}}}}}}):[];
 const [chargeTotals,paymentTotals]=ids.length?await Promise.all([
  prisma.feeCharge.groupBy({by:["studentId"],where:{studentId:{in:ids}},_sum:{amount:true}}),
  prisma.payment.groupBy({by:["studentId"],where:{studentId:{in:ids},status:PaymentStatus.CONFIRMED},_sum:{amount:true}})
 ]):[[],[]];
 const chargedByStudent=new Map(chargeTotals.map(x=>[x.studentId,Number(x._sum.amount||0)]));
 const paidByStudent=new Map(paymentTotals.map(x=>[x.studentId,Number(x._sum.amount||0)]));
 const reportKey=(studentId,yearId,termId)=>studentId+"|"+yearId+"|"+termId;
 const children=links.map(({isPrimary,student})=>{
  const charged=chargedByStudent.get(student.id)||0;
  const paid=paidByStudent.get(student.id)||0;
  const enrollment=student.enrollments[0];
  const reports=releasedReports.filter(r=>r.studentId===student.id).map(r=>{const entries=reportResults.filter(x=>x.studentId===student.id&&x.assessment.academicYearId===r.academicYearId&&x.assessment.termId===r.termId);const names=[...new Set([...learningAreasForGrade(r.classStream.grade.level),...entries.map(x=>x.assessment.subject.name)])];const subjects=names.flatMap(name=>{const matching=entries.filter(x=>x.assessment.subject.name===name);return matching.length?matching.map(x=>({subject:name,assessment:x.assessment.title,score:x.score===null?null:Number(x.score),achievement:x.achievement,teacherComment:x.teacherComment,teacherName:[x.assessment.createdBy.firstName,x.assessment.createdBy.lastName].join(" ")})):[{subject:name,assessment:"N/A",score:null,achievement:"N/A",teacherComment:"N/A",teacherName:"N/A"}];});return {id:r.id,term:r.term.name,academicYear:r.academicYear.name,className:r.classStream.grade.name+" "+r.classStream.name,classTeacherComment:r.classTeacherComment,headteacherComment:r.headteacherComment,learnerStrengths:r.learnerStrengths,areasForSupport:r.areasForSupport,coreCompetencies:r.coreCompetencies,coreValues:r.coreValues,communityServiceLearning:r.communityServiceLearning,pertinentContemporaryIssues:r.pertinentContemporaryIssues,learnerConduct:r.learnerConduct,attendancePresent:r.attendancePresent,attendanceAbsent:r.attendanceAbsent,releasedAt:r.releasedAt,subjects};});
  return {id:student.id,admissionNumber:student.admissionNumber,name:[student.firstName,student.middleName,student.lastName].filter(Boolean).join(" "),isPrimary,className:enrollment?enrollment.classStream.grade.name+" "+enrollment.classStream.name:null,academicYear:enrollment?.academicYear.name||null,attendance:student.attendance,progress:student.assessmentResults.map(x=>({score:x.score===null?null:Number(x.score),achievement:x.achievement,teacherComment:x.teacherComment,title:x.assessment.title,kind:x.assessment.kind,date:x.assessment.assessmentDate,maxScore:x.assessment.maxScore===null?null:Number(x.assessment.maxScore),subject:x.assessment.subject.name,term:x.assessment.term?.name||null})),reports,finance:{charged,paid,balance:Math.max(0,charged-paid),credit:Math.max(0,paid-charged),charges:student.feeCharges,payments:student.payments}};
 });
 res.json({children});
}catch(e){next(e);}});
export default router;
