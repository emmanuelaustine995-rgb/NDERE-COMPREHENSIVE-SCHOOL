import { Router } from "express";
import { PrismaClient, UserRole, PaymentMethod, PaymentStatus } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { sendSchoolNotifications } from "../services/notifications.js";

const router=Router(), prisma=new PrismaClient();
const managers=allowRoles(UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD,UserRole.BURSAR);
const chargeSchema=z.object({studentId:z.string().min(1),description:z.string().trim().min(2).max(160),category:z.string().trim().min(2).max(60),amount:z.number().positive().max(10000000),academicYear:z.string().trim().max(20).optional()});
const paymentSchema=z.object({studentId:z.string().min(1),amount:z.number().positive().max(10000000),method:z.enum(["CASH","BANK","OTHER"]),payerPhone:z.string().trim().max(25).optional()});
router.use(requireAuth);

async function studentBalance(tx,schoolId,studentId){
 const student=await tx.student.findFirst({where:{id:studentId,schoolId},select:{id:true}});
 if(!student)return null;
 const [charges,payments]=await Promise.all([
  tx.feeCharge.aggregate({where:{studentId},_sum:{amount:true}}),
  tx.payment.aggregate({where:{studentId,status:PaymentStatus.CONFIRMED},_sum:{amount:true}})
 ]);
 const charged=Number(charges._sum.amount||0),paid=Number(payments._sum.amount||0);
 return {studentId,charged,paid,balance:Math.max(0,charged-paid),credit:Math.max(0,paid-charged)};
}

router.get("/summary",managers,async(req,res,next)=>{try{
 const schoolId=req.user.schoolId;
 const students=await prisma.student.findMany({where:{schoolId,isActive:true},select:{id:true,admissionNumber:true,firstName:true,middleName:true,lastName:true,feeCharges:{select:{amount:true}},payments:{where:{status:PaymentStatus.CONFIRMED},select:{amount:true}}},orderBy:{lastName:"asc"}});
 let billed=0,collected=0;
 const rows=students.map(s=>{const charged=s.feeCharges.reduce((n,x)=>n+Number(x.amount),0),paid=s.payments.reduce((n,x)=>n+Number(x.amount),0);billed+=charged;collected+=paid;return {id:s.id,admissionNumber:s.admissionNumber,name:[s.firstName,s.middleName,s.lastName].filter(Boolean).join(" "),charged,paid,balance:Math.max(0,charged-paid),credit:Math.max(0,paid-charged)};});
 const payments=await prisma.payment.findMany({where:{student:{schoolId}},orderBy:{createdAt:"desc"},take:30,select:{id:true,amount:true,method:true,status:true,providerReference:true,receiptNumber:true,receiptIssuedAt:true,payerPhone:true,createdAt:true,receivedAt:true,student:{select:{admissionNumber:true,firstName:true,lastName:true}}}});
 res.json({summary:{learners:students.length,billed,collected,outstanding:Math.max(0,billed-collected),credit:Math.max(0,collected-billed)},accounts:rows,payments});
 }catch(e){next(e);}});

router.post("/charges",managers,async(req,res,next)=>{try{
 const parsed=chargeSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Check the fee charge details",details:parsed.error.flatten()});
 const d=parsed.data;
 const result=await prisma.$transaction(async tx=>{
  const student=await tx.student.findFirst({where:{id:d.studentId,schoolId:req.user.schoolId},select:{id:true}});
  if(!student)throw Object.assign(new Error("Learner not found in this school"),{status:404});
  const account=await tx.feeAccount.upsert({where:{studentId_currency:{studentId:d.studentId,currency:"KES"}},create:{studentId:d.studentId,currency:"KES"},update:{}});
  const charge=await tx.feeCharge.create({data:{studentId:d.studentId,feeAccountId:account.id,description:d.description,category:d.category,amount:d.amount,academicYear:d.academicYear||null}});
  await tx.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"FEE_CHARGE_CREATED",entityType:"FeeCharge",entityId:charge.id,details:{amount:d.amount,category:d.category}}});
  return charge;
 });
 res.status(201).json({message:"Fee charge added",charge:result});
 }catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e);}});

router.post("/payments",managers,async(req,res,next)=>{try{
 const parsed=paymentSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:"Check the payment details",details:parsed.error.flatten()});
 const d=parsed.data;
 const payment=await prisma.$transaction(async tx=>{
  const student=await tx.student.findFirst({where:{id:d.studentId,schoolId:req.user.schoolId},select:{id:true}});
  if(!student)throw Object.assign(new Error("Learner not found in this school"),{status:404});
  const account=await tx.feeAccount.upsert({where:{studentId_currency:{studentId:d.studentId,currency:"KES"}},create:{studentId:d.studentId,currency:"KES"},update:{}});
  const reference="NDR-"+Date.now().toString(36).toUpperCase()+"-"+randomBytes(3).toString("hex").toUpperCase();
  const p=await tx.payment.create({data:{studentId:d.studentId,feeAccountId:account.id,amount:d.amount,method:d.method,status:PaymentStatus.PENDING,providerReference:reference,payerPhone:d.payerPhone||null}});
  await tx.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"PAYMENT_RECORDED_PENDING_VERIFICATION",entityType:"Payment",entityId:p.id,details:{amount:d.amount,method:d.method}}});
  return p;
 });
 res.status(201).json({message:"Payment recorded as pending. It will affect the learner balance only after verification.",payment});
 }catch(e){if(e.status)return res.status(e.status).json({error:e.message});if(e.code==="P2002")return res.status(409).json({error:"Payment reference already exists"});next(e);}});

router.post("/payments/:id/verify",managers,async(req,res,next)=>{try{
 const payment=await prisma.$transaction(async tx=>{
  const existing=await tx.payment.findFirst({where:{id:req.params.id,student:{schoolId:req.user.schoolId}},select:{id:true,status:true}});
  if(!existing)throw Object.assign(new Error("Payment not found"),{status:404});
  const now=new Date();const receiptNumber="NDR-"+now.getFullYear()+"-"+randomBytes(8).toString("hex").toUpperCase();
  const claimed=await tx.payment.updateMany({where:{id:existing.id,status:PaymentStatus.PENDING},data:{status:PaymentStatus.CONFIRMED,verifiedAt:now,receivedAt:now,receivedByUserId:req.user.id,receiptNumber,receiptIssuedAt:now}});
  if(claimed.count!==1)throw Object.assign(new Error("This payment has already been processed. Refresh the finance register."),{status:409});
  const updated=await tx.payment.findUnique({where:{id:existing.id}});
  await tx.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"PAYMENT_CONFIRMED",entityType:"Payment",entityId:updated.id,details:{amount:Number(updated.amount),reference:updated.providerReference}}});
  return updated;
 });
 const student=await prisma.student.findFirst({where:{id:payment.studentId,schoolId:req.user.schoolId},include:{guardians:{include:{guardian:{select:{phone:true}}}}}});
 const phones=(student?.guardians||[]).map(x=>x.guardian.phone);
 void sendSchoolNotifications(phones,"NDERE COMPREHENSIVE SCHOOL: Fee payment confirmed for "+(student?.firstName||"learner")+" "+(student?.lastName||"")+". Amount: KES "+Number(payment.amount).toLocaleString("en-KE")+". Receipt: "+payment.receiptNumber+". Thank you.");
 res.json({message:"Payment verified and official receipt issued. SMS and WhatsApp notifications are being sent where configured.",payment});
 }catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e);}});

router.post("/payments/:id/reverse",managers,async(req,res,next)=>{try{
 const parsed=z.object({reason:z.string().trim().min(10).max(500)}).safeParse(req.body);
 if(!parsed.success)return res.status(400).json({error:"Provide a clear reversal reason of at least 10 characters"});
 const result=await prisma.$transaction(async tx=>{
  const existing=await tx.payment.findFirst({where:{id:req.params.id,student:{schoolId:req.user.schoolId}},select:{id:true,status:true,amount:true,providerReference:true,receiptNumber:true,studentId:true}});
  if(!existing)throw Object.assign(new Error("Payment not found"),{status:404});
  if(existing.status!==PaymentStatus.CONFIRMED)throw Object.assign(new Error("Only a verified payment can be reversed. Refresh the finance register."),{status:409});
  const changed=await tx.payment.updateMany({where:{id:existing.id,status:PaymentStatus.CONFIRMED},data:{status:PaymentStatus.REVERSED}});
  if(changed.count!==1)throw Object.assign(new Error("This payment has already been processed. Refresh the finance register."),{status:409});
  await tx.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"PAYMENT_REVERSED",entityType:"Payment",entityId:existing.id,details:{amount:Number(existing.amount),reference:existing.providerReference,receiptNumber:existing.receiptNumber,reason:parsed.data.reason}}});
  return {id:existing.id,receiptNumber:existing.receiptNumber};
 });
 res.json({message:"Payment reversed. The original receipt remains in the audit history and is marked reversed.",payment:result});
 }catch(e){if(e.status)return res.status(e.status).json({error:e.message});next(e);}});
router.get("/payments/:id/receipt",async(req,res,next)=>{try{
 if(![UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD,UserRole.BURSAR,UserRole.PARENT].includes(req.user.role))return res.status(403).json({error:"You are not authorised to view payment receipts"});
 const payment=await prisma.payment.findFirst({where:{id:req.params.id,status:{in:[PaymentStatus.CONFIRMED,PaymentStatus.REVERSED]},receiptNumber:{not:null},student:{schoolId:req.user.schoolId}},include:{student:{select:{id:true,schoolId:true,admissionNumber:true,firstName:true,middleName:true,lastName:true,school:{select:{name:true,county:true}},guardians:{select:{guardianId:true}}}},receivedBy:{select:{firstName:true,lastName:true}}}});
 if(!payment)return res.status(404).json({error:"Confirmed receipt not found"});
 if(req.user.role===UserRole.PARENT){
  const account=await prisma.user.findFirst({where:{id:req.user.id,schoolId:req.user.schoolId,role:UserRole.PARENT,isActive:true},select:{guardianId:true}});
  if(!account?.guardianId||!payment.student.guardians.some(x=>x.guardianId===account.guardianId))return res.status(403).json({error:"This receipt is not linked to your guardian account"});
 }
 res.json({receipt:{status:payment.status,receiptNumber:payment.receiptNumber,issuedAt:payment.receiptIssuedAt,school:payment.student.school,learner:{name:[payment.student.firstName,payment.student.middleName,payment.student.lastName].filter(Boolean).join(" "),admissionNumber:payment.student.admissionNumber},amount:Number(payment.amount),currency:"KES",method:payment.method,providerReference:payment.providerReference,receivedAt:payment.receivedAt,receivedBy:payment.receivedBy?[payment.receivedBy.firstName,payment.receivedBy.lastName].join(" "):"School finance office"}});
 }catch(e){next(e);}});
export default router;
