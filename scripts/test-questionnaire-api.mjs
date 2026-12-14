const base='http://127.0.0.1:8787'
const suffix=Date.now().toString().slice(-6)
const departmentName=`问卷API部门-${suffix}`
const employeeName=`问卷API员工-${suffix}`
const username=`survey${suffix}`
const password='Survey123!'
let adminCookie=''
let employeeCookie=''
let departmentId=null
let employeeId=null
let questionnaireId=null
const api=async(url,options={},cookie=adminCookie)=>{const response=await fetch(`${base}${url}`,{...options,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...(options.headers||{})}});const setCookie=response.headers.getSetCookie?.()[0];return{status:response.status,body:await response.json().catch(()=>null),cookie:setCookie?setCookie.split(';')[0]:cookie}}
const assert=(condition,message)=>{if(!condition)throw new Error(message)}
try{
  const adminLogin=await api('/api/auth/login',{method:'POST',body:JSON.stringify({username:'admin',password:'admin123'})},'')
  assert(adminLogin.status===200,'管理员登录失败');adminCookie=adminLogin.cookie
  const department=await api('/api/departments',{method:'POST',body:JSON.stringify({name:departmentName,parentId:'company'})})
  assert(department.status===201,`创建部门失败 ${department.status}`);departmentId=department.body.data.id
  const employee=await api('/api/admin/employees',{method:'POST',body:JSON.stringify({username,displayName:employeeName,employeeNo:`Q-${suffix}`,departmentId,password})})
  assert(employee.status===201,`创建员工失败 ${employee.status}`);employeeId=employee.body.data.id
  const created=await api('/api/questionnaires',{method:'POST',body:JSON.stringify({title:`员工满意度问卷-${suffix}`,description:'接口自动化测试问卷',employeeIds:[employeeId],dueAt:new Date(Date.now()+86400000).toISOString(),questions:[{title:'你对办公环境是否满意？',type:'single',required:true,options:['满意','一般','不满意']},{title:'你希望改善哪些方面？',type:'multiple',required:true,options:['办公设备','网络','休息区']},{title:'还有什么建议？',type:'text',required:false,options:[]},{title:'请给整体体验评分',type:'rating',required:true,options:[]}]})})
  assert(created.status===201,`创建问卷失败 ${created.status} ${JSON.stringify(created.body)}`);questionnaireId=created.body.data.id
  assert(created.body.data.questionCount===4,'问卷题目数量不正确')
  const questions=created.body.data.questions
  const employeeLogin=await api('/api/auth/login',{method:'POST',body:JSON.stringify({username,password})},'')
  assert(employeeLogin.status===200,'员工登录失败');employeeCookie=employeeLogin.cookie
  const portal=await api('/api/portal/questionnaires',{},employeeCookie)
  const assigned=portal.body.data.items.find((item)=>item.id===questionnaireId)
  assert(assigned?.recipient?.status==='pending','员工端没有收到问卷')
  const missing=await api(`/api/portal/questionnaires/${questionnaireId}/submit`,{method:'POST',body:JSON.stringify({answers:{}})},employeeCookie)
  assert(missing.status===400,'必答题缺失时没有拦截')
  const answers={[questions[0].id]:'满意',[questions[1].id]:['办公设备','网络'],[questions[2].id]:'希望增加更多绿植',[questions[3].id]:5}
  const submitted=await api(`/api/portal/questionnaires/${questionnaireId}/submit`,{method:'POST',body:JSON.stringify({answers})},employeeCookie)
  assert(submitted.status===200,`员工提交失败 ${submitted.status} ${JSON.stringify(submitted.body)}`)
  assert(submitted.body.data.recipient.status==='submitted','员工提交状态不正确')
  const adminList=await api('/api/questionnaires')
  const task=adminList.body.data.items.find((item)=>item.id===questionnaireId)
  assert(task?.submittedCount===1,'管理端未看到提交记录')
  assert(task.recipients[0].answers[questions[2].id]==='希望增加更多绿植','文本答案未保存')
  assert(task.questionStats.find((item)=>item.questionId===questions[0].id)?.options.find((item)=>item.label==='满意')?.count===1,'单选统计不正确')
  assert(task.questionStats.find((item)=>item.questionId===questions[3].id)?.average===5,'评分统计不正确')
  console.log(JSON.stringify({created:true,employeeReceived:true,requiredValidation:true,submitted:true,adminResultVisible:true,questionStats:true},null,2))
}finally{
  if(questionnaireId)await api(`/api/questionnaires/${questionnaireId}`,{method:'DELETE'}).catch(()=>{})
  if(employeeId)await api(`/api/admin/employees/${employeeId}`,{method:'DELETE'}).catch(()=>{})
  if(departmentId)await api(`/api/departments/${departmentId}`,{method:'DELETE'}).catch(()=>{})
}