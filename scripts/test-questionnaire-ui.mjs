import { chromium } from 'playwright'
import fs from 'node:fs'
const base='http://127.0.0.1:8787'
const suffix=Date.now().toString().slice(-6)
const departmentName=`问卷UI部门-${suffix}`
const employeeName=`问卷UI员工-${suffix}`
const username=`surveyui${suffix}`
const password='SurveyUi123!'
const title=`问卷调查UI测试-${suffix}`
let adminCookie='';let departmentId=null;let employeeId=null;let questionnaireId=null
const api=async(url,options={})=>{const response=await fetch(`${base}${url}`,{...options,headers:{'Content-Type':'application/json',...(adminCookie?{Cookie:adminCookie}:{}),...(options.headers||{})}});const setCookie=response.headers.getSetCookie?.()[0];if(setCookie)adminCookie=setCookie.split(';')[0];return{status:response.status,body:await response.json().catch(()=>null)}}
const assert=(condition,message)=>{if(!condition)throw new Error(message)}
const login=async(page,account,secret)=>{await page.goto('http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});await page.waitForTimeout(450);await page.locator('.login-input input').nth(0).fill(account);await page.locator('.login-input input').nth(1).fill(secret);await page.locator('.login-submit').click()}
try{
  const loginAdmin=await api('/api/auth/login',{method:'POST',body:JSON.stringify({username:'admin',password:'admin123'})});assert(loginAdmin.status===200,'管理员登录失败')
  const department=await api('/api/departments',{method:'POST',body:JSON.stringify({name:departmentName,parentId:'company'})});departmentId=department.body.data.id
  const employee=await api('/api/admin/employees',{method:'POST',body:JSON.stringify({username,displayName:employeeName,employeeNo:`Q-UI-${suffix}`,departmentId,password})});employeeId=employee.body.data.id
  const browser=await chromium.launch({channel:'chrome'});const errors=[]
  try{
    const adminContext=await browser.newContext({viewport:{width:1600,height:1000}});const adminPage=await adminContext.newPage();adminPage.on('pageerror',(error)=>errors.push(error.message));adminPage.on('console',(message)=>{if(message.type()==='error'&&!message.text().includes('401'))errors.push(message.text())})
    await login(adminPage,'admin','admin123');await adminPage.waitForSelector('.app-shell');await adminPage.locator('.primary-nav').getByRole('button',{name:'工具箱',exact:true}).click();await adminPage.locator('.module-nav-toolbox').getByRole('button',{name:'问卷调查',exact:true}).click();await adminPage.waitForSelector('.questionnaire-page')
    await adminPage.getByRole('button',{name:'新建问卷',exact:true}).click();await adminPage.waitForSelector('.questionnaire-composer-modal')
    const form=adminPage.locator('.questionnaire-form');await form.locator(':scope > label > input').nth(0).fill(title);await form.locator(':scope > label > textarea').fill('验证问卷创建、员工填写和管理端查看答卷')
    await form.locator('.questionnaire-question-editor').nth(0).locator('header input').fill('你对当前办公环境满意吗？')
    await adminPage.getByRole('button',{name:'添加题目',exact:true}).click();const second=form.locator('.questionnaire-question-editor').nth(1);await second.locator('header input').fill('你还有哪些建议？');await second.locator('.questionnaire-question-controls select').selectOption('text')
    await adminPage.locator('.file-recipient-row',{hasText:employeeName}).locator('input').check();await adminPage.getByRole('button',{name:'发布问卷',exact:true}).click();await adminPage.waitForSelector('.questionnaire-composer-modal',{state:'detached'});await adminPage.locator('.questionnaire-card',{hasText:title}).waitFor({timeout:10000})
    questionnaireId=(await api('/api/questionnaires')).body.data.items.find((item)=>item.title===title)?.id;assert(questionnaireId,'管理端没有创建问卷');fs.mkdirSync('test-results',{recursive:true});await adminPage.screenshot({path:'test-results/questionnaire-admin.png'})
    const employeeContext=await browser.newContext({viewport:{width:1500,height:950}});const employeePage=await employeeContext.newPage();employeePage.on('pageerror',(error)=>errors.push(error.message));employeePage.on('console',(message)=>{if(message.type()==='error'&&!message.text().includes('401'))errors.push(message.text())})
    await login(employeePage,username,password);await employeePage.waitForSelector('.employee-portal');await employeePage.getByRole('button',{name:/问卷调查/}).click();await employeePage.waitForSelector('.employee-questionnaire-modal');const card=employeePage.locator('.employee-questionnaire-card',{hasText:title});await card.waitFor({timeout:10000});await card.getByRole('button',{name:'提交问卷',exact:true}).click();await employeePage.getByText(/请完成必答题/).waitFor({timeout:5000});await card.locator('.employee-questionnaire-options label').filter({hasText:/^满意$/}).locator('input').check();await card.locator('.employee-questionnaire-question textarea').fill('建议增加绿植和休息区');await card.getByRole('button',{name:'提交问卷',exact:true}).click();await card.getByText('已提交',{exact:true}).waitFor({timeout:10000});await employeePage.screenshot({path:'test-results/questionnaire-employee.png'})
    await adminPage.getByRole('button',{name:'刷新',exact:true}).click();await adminPage.waitForTimeout(800);await adminPage.locator('.questionnaire-card',{hasText:title}).getByRole('button',{name:'接收人与答卷',exact:true}).click();await adminPage.getByRole('button',{name:'查看答卷',exact:true}).click();await adminPage.waitForSelector('.questionnaire-result-modal');const text=await adminPage.locator('.questionnaire-result-modal').innerText();assert(text.includes(employeeName),'答卷没有显示员工姓名');assert(text.includes('建议增加绿植和休息区'),'答卷没有显示文本回答');assert(text.includes('满意'),'答卷没有显示单选回答');await adminPage.screenshot({path:'test-results/questionnaire-result.png'});await employeeContext.close();await adminContext.close()
  }finally{await browser.close()}
  assert(errors.length===0,errors.join(' | '));console.log(JSON.stringify({adminCreate:true,employeeReceived:true,requiredValidation:true,employeeSubmitted:true,adminResult:true,stats:true,screenshots:3,errors},null,2))
}finally{
  if(questionnaireId)await api(`/api/questionnaires/${questionnaireId}`,{method:'DELETE'}).catch(()=>{})
  if(employeeId)await api(`/api/admin/employees/${employeeId}`,{method:'DELETE'}).catch(()=>{})
  if(departmentId)await api(`/api/departments/${departmentId}`,{method:'DELETE'}).catch(()=>{})
}
