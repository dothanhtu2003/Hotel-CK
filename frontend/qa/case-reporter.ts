import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Reporter, Suite, TestCase, TestResult, TestStep } from '@playwright/test/reporter';
export default class CaseReporter implements Reporter {
  cases = new Map<string, {id:string; title:string; file:string; line:number; steps:string[]; assertions:string[]; status?:string; actual?:string; annotations?:unknown; attachments?:unknown}>();
  onBegin(_config: unknown, suite: Suite) {
    suite.allTests().forEach((t,i)=>this.cases.set(t.id,{id:`TC-${String(i+1).padStart(3,'0')}`,title:t.title,file:t.location.file,line:t.location.line,steps:[],assertions:[]}));
  }
  onStepEnd(test:TestCase,_result:TestResult,step:TestStep) {
    const c=this.cases.get(test.id)!;
    if(step.category==='expect') c.assertions.push(step.title);
    else if(['pw:api','test.step'].includes(step.category)) c.steps.push(step.title);
  }
  onTestEnd(test:TestCase,result:TestResult) {
    const c=this.cases.get(test.id)!;
    c.status=result.status==='passed'?'PASS':result.status==='skipped'?'BLOCKED':'FAIL';
    c.actual=result.errors.map(e=>e.message).join('\n') || (c.status==='PASS'?`Các assertion đã thực thi thành công; ${result.duration} ms.`:'Chưa thực thi do điều kiện môi trường.');
    c.annotations=test.annotations;
    c.attachments=result.attachments.map(a=>({name:a.name,path:a.path,contentType:a.contentType,body:a.body?.toString('utf8')}));
  }
  onEnd() {
    const folder=fileURLToPath(new URL('../../qa-results/',import.meta.url));mkdirSync(folder,{recursive:true});
    writeFileSync(folder+'cases-raw.json',JSON.stringify([...this.cases.values()],null,2));
  }
}
