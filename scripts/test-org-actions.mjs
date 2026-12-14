import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const port=8794
const tempDir=fs.mkdtempSync(path.join(os.tmpdir(),'aqs-org-actions-'))
const child=spawn(process.execPath,['server/index.js'],{cwd:process.cwd(),env:{...process.env,API_PORT:String(port),DB_PATH:path.join(tempDir,'test.db'),ADMIN_PASSWORD:'admin123'},stdio:['ignore','pipe','pipe']})
const base=`http://127.0.0.1:${port}`
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms))
let ready=false
for(let i=0;i<50;i++){await sleep(120);try{if((await fetch(`${base}/api/health`)).ok){ready=true;break}}catch{}}
if(!ready)throw new Error('API not ready')
let cookie=''
const req=async(url,options={})=>{const res=await fetch(`${base}${url}`,{...options,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...(options.headers||{})}});const sc=res.headers.getSetCookie?.()[0];if(sc)cookie=sc.split(';')[0];return{status:res.status,body:await res.json().catch(()=>null)}}
const out={}
await req('/api/auth/login',{method:'POST',body:JSON.stringify({username:'admin',password:'admin123'})})
const a=await req('/api/departments',{method:'POST',body:JSON.stringify({name:'测试岗位A',parentId:'company'})})
const b=await req('/api/departments',{method:'POST',body:JSON.stringify({name:'测试岗位B',parentId:a.body.data.id})})
const employee=await req('/api/devices',{method:'POST',body:JSON.stringify({name:'测试员工',departmentId:a.body.data.id,ip:'10.20.30.40'})})
out.rename= (await req(`/api/departments/${a.body.data.id}`,{method:'PATCH',body:JSON.stringify({name:'测试岗位A-已改名'})})).status
out.moveChild=(await req(`/api/departments/${b.body.data.id}`,{method:'PATCH',body:JSON.stringify({parentId:'company'})})).status
const delDept=await req(`/api/departments/${a.body.data.id}`,{method:'DELETE'})
out.deleteDepartment=delDept.status
out.movedEmployees=delDept.body?.data?.movedEmployeeCount
const tree=await req('/api/organizations/tree')
const root=tree.body.data[0]
const ungrouped=root.children.find(n=>n.id==='ungrouped')
out.employeeInUngrouped=ungrouped?.children?.some(n=>n.id===employee.body.data.id)
out.childMovedToRoot=root.children.some(n=>n.id===b.body.data.id)
out.deleteEmployee=(await req(`/api/devices/${employee.body.data.id}`,{method:'DELETE'})).status
const after=await req('/api/organizations/tree')
out.employeeDeleted=!after.body.data[0].children.flatMap(n=>n.children||[]).some(n=>n.id===employee.body.data.id)
console.log(JSON.stringify(out,null,2))
child.kill();await new Promise(r=>child.once('exit',r));fs.rmSync(tempDir,{recursive:true,force:true})
