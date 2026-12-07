import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { createHash } from 'node:crypto';
import path from 'node:path';
import ts from 'typescript';
import { vietnameseTitle, humanExpectation } from './case-language.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const out=path.join(root,'qa-results');mkdirSync(out,{recursive:true});
const cases=JSON.parse(readFileSync(path.join(out,'cases-raw.json'),'utf8'));
const result=JSON.parse(readFileSync(path.join(out,'results.json'),'utf8'));
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function walk(dir){return readdirSync(dir).flatMap(n=>{const p=path.join(dir,n);return statSync(p).isDirectory()?walk(p):[p];});}
const files=['src','frontend/src','prisma','scripts','tests','frontend/tests','frontend/scripts'].flatMap(p=>walk(path.join(root,p))).filter(p=>!p.includes('.generated.')&&/\.(ts|tsx|sql|mjs|ps1|json|css|prisma)$/.test(p));
const inventory=files.map(p=>{const s=readFileSync(p,'utf8');return {file:path.relative(root,p),lines:s.split('\n').length,sha256:createHash('sha256').update(s).digest('hex'),exports:[...s.matchAll(/(?:export\s+)?(?:async\s+)?(?:class|function|interface|type|const)\s+(\w+)/g)].map(m=>m[1]),rules:s.split('\n').map((text,i)=>({line:i+1,text:text.trim()})).filter(x=>/throw new|RAISE EXCEPTION|CONSTRAINT|@Roles|@Min\(|@Max\(/.test(x.text))};});
writeFileSync(path.join(out,'source-inventory.json'),JSON.stringify(inventory,null,2));
const modules={auth:'Xác thực, phiên đăng nhập, hồ sơ và giao diện',guest:'Cổng khách: phòng, đặt phòng, dịch vụ, hóa đơn',housekeeping:'Buồng phòng: phân công và thực hiện công việc',reception:'Lễ tân: booking, hóa đơn và thu tiền', 'front-desk':'Đặt phòng tại quầy',kamra:'Bảng phòng và lịch lưu trú',i18n:'Đa ngôn ngữ và giao diện theo vai trò',business:'API: dữ liệu biên và ràng buộc nghiệp vụ',operations:'API: vận hành, sở hữu và đồng thời'};
const translate=s=>s.replace(/Expect /g,'Kiểm tra ').replace(/Navigate to /g,'Mở ').replace(/Fill /g,'Nhập ').replace(/Click /g,'Nhấn ').replace(/Check /g,'Chọn ').replace(/Select option /g,'Chọn giá trị ').replace(/Evaluate /g,'Đọc trạng thái ').replace(/Take screenshot/g,'Chụp ảnh').replace(/Create request context/g,'Tạo phiên HTTP').replace(/Launch browser/g,'Khởi chạy trình duyệt');
function sourceBlock(c){
 const s=readFileSync(c.file,'utf8'),ast=ts.createSourceFile(c.file,s,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let best;
 function visit(n){if(ts.isCallExpression(n)&&/^test\s*\(/.test(n.getText(ast))){const line=ast.getLineAndCharacterOfPosition(n.getStart(ast)).line+1;if(line===c.line&&(!best||n.end-n.pos<best.end-best.pos))best=n;}ts.forEachChild(n,visit);}visit(ast);
 if(best){let parent=best.parent;while(parent&&!ts.isSourceFile(parent)){if(ts.isForOfStatement(parent)||ts.isForStatement(parent))best=parent;parent=parent.parent;}return best.getText(ast);}
 return s.split('\n').slice(Math.max(0,c.line-2),c.line+8).join('\n');
}
const rows=cases.map(c=>{
 const module=Object.keys(modules).find(k=>path.basename(c.file).startsWith(k))||'business';
 const source=sourceBlock(c);
 const expects=source.split('\n').filter(l=>/expect\(|expect\./.test(l)).map(l=>l.trim()).join('\n');
 const actions=[...new Set(c.steps)].map(translate);
 const steps=actions.length?actions.join('\n'):'Chưa chạy: kiểm tra điều kiện môi trường trước khi thực thi.';
 const expected=humanExpectation(c.title,modules[module])+'\n\nAssertion chi tiết:\n'+(expects||[...new Set(c.assertions)].map(translate).join('\n')||'Chạy trên sandbox độc lập và xác minh kết quả thật; không sử dụng phản hồi giả lập.');
 const pre='Backend NestJS thật cổng 3301; React/Vite cổng 5174; database hotel_e2e_<UUID> riêng, áp dụng migrations gốc. '+(module==='auth'?'Tài khoản kiểm thử ACTIVE/DISABLED theo kịch bản.':'Tài khoản có vai trò theo kịch bản; dữ liệu được tạo bằng API hoặc fixture trong database riêng.');
 const data='Mã test chứa giá trị đầu vào cụ thể bên dưới. Fixture: phòng thường 650000.25 VND/đêm, phòng Counter 650000.00, phòng HK 100000.25; sức chứa 2 hoặc 4 tùy loại; dịch vụ 45000.25 và 80000.50 VND; gia hạn theo code hiện tại 1000.00 VND/đêm; email @frontend-test.invalid; UUID mới mỗi lần chạy. Không sử dụng tài khoản thật.\n'+source;
 const blocked=c.annotations?.filter(a=>a.type==='skip').map(a=>a.description).join('; ');
 return {...c,title:vietnameseTitle(c.title),originalTitle:c.title,module:modules[module],pre,steps,expected,data,actual:blocked||c.actual};
});
const headers=['Test Case ID','Tên chức năng','Điều kiện tiên quyết','Các bước thực hiện','Dữ liệu kiểm thử','Kết quả mong đợi','Kết quả thực tế','Trạng thái PASS/FAIL/BLOCKED','Mã nguồn','Minh chứng'];
const csv=rows.map(c=>[c.id,c.module+' | '+c.title,c.pre,c.steps,c.data,c.expected,c.actual,c.status,path.relative(root,c.file)+':'+c.line,(c.attachments||[]).map(a=>a.path||a.name).join('\n')]);
writeFileSync(path.join(out,'test-cases.csv'),'\ufeff'+[headers,...csv].map(r=>r.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n'));
const totals=Object.fromEntries(['PASS','FAIL','BLOCKED'].map(k=>[k,rows.filter(c=>c.status===k).length]));
const rel=p=>path.relative(out,p).replaceAll('\\','/');
const links=c=>(c.attachments||[]).filter(a=>a.path).map(a=>`<a href="${esc(rel(a.path))}">${esc(a.name)}</a>`).join(' · ');
const details=(label,value)=>`<details><summary>${label}</summary><pre>${esc(value)}</pre></details>`;
const html=`<!doctype html><html lang="vi"><meta charset="utf-8"><title>Bảng Test Case – Hotel CK</title><style>body{font:15px system-ui;margin:28px;color:#172638}h1{font-size:26px}table{border-collapse:collapse;width:100%}td,th{padding:12px;border:1px solid #cbd5e1;text-align:left;vertical-align:top}th{background:#e2e8f0;position:sticky;top:0}pre{white-space:pre-wrap;overflow-wrap:anywhere;max-width:650px;max-height:420px;overflow:auto}summary{cursor:pointer}input,select{padding:10px;margin:10px}.PASS{color:#087440}.FAIL{color:#b42318}.BLOCKED{color:#8a5700}a{color:#175cd3}</style><h1>Bảng Test Case – Hotel CK</h1><p>Ngày chạy theo Asia/Bangkok: ${esc(new Date(result.stats.startTime).toLocaleString('vi-VN',{timeZone:'Asia/Bangkok'}))}. Tổng ${rows.length}: <b class="PASS">${totals.PASS} PASS</b> · <b class="FAIL">${totals.FAIL} FAIL</b> · <b class="BLOCKED">${totals.BLOCKED} BLOCKED</b>.</p><p>Trình duyệt: Google Chrome (Chromium). API case dùng Playwright APIRequestContext. Mã nghiệp vụ không thay đổi. Test bỏ qua được hiển thị BLOCKED.</p><p><a href="playwright-report/index.html">Báo cáo HTML Playwright</a> · <a href="test-cases.csv">Bảng CSV</a> · <a href="BAO-CAO-QA.html">Phân tích và kết luận</a></p><input id="q" placeholder="Tìm ID, chức năng, tên test"><select id="status"><option value="">Tất cả</option><option>PASS</option><option>FAIL</option><option>BLOCKED</option></select><table><thead><tr>${headers.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(c=>`<tr data-status="${c.status}"><td>${c.id}</td><td>${esc(c.module)}<br><small>${esc(c.title)}</small></td><td>${esc(c.pre)}</td><td>${details('Các bước đã thực thi',c.steps)}</td><td>${details('Giá trị đầu vào và kịch bản',c.data)}</td><td>${details('Assertion và kết quả mong đợi',c.expected)}</td><td>${details('Kết quả thực tế',c.actual)}</td><td class="${c.status}">${c.status}</td><td>${esc(path.relative(root,c.file))}:${c.line}</td><td>${links(c)}</td></tr>`).join('')}</tbody></table><script>function filter(){for(const r of document.querySelectorAll('tbody tr'))r.hidden=!(r.textContent.toLowerCase().includes(q.value.toLowerCase())&&(!status.value||r.dataset.status===status.value))}q.oninput=filter;document.getElementById('status').onchange=function(){for(const r of document.querySelectorAll('tbody tr'))r.hidden=!(r.textContent.toLowerCase().includes(q.value.toLowerCase())&&(!this.value||r.dataset.status===this.value))}</script></html>`;
const interactiveHtml=html.replace('<script>function filter()',"<script>const q=document.getElementById('q'),statusFilter=document.getElementById('status');function filter()").replaceAll('status.value','statusFilter.value');
writeFileSync(path.join(out,'test-cases.html'),interactiveHtml);
const fixtureManifest=JSON.parse(readFileSync(path.join(root,'.local/frontend-e2e-fixtures.json'),'utf8'));
delete fixtureManifest.password;
writeFileSync(path.join(out,'test-data-manifest.json'),JSON.stringify(fixtureManifest,null,2));
writeFileSync(path.join(out,'summary.json'),JSON.stringify({totals,total:rows.length,start:result.stats.startTime,durationMs:result.stats.duration,filesRead:inventory.length,sourceLines:inventory.reduce((n,f)=>n+f.lines,0),failures:rows.filter(c=>c.status==='FAIL').map(c=>({id:c.id,title:c.title,actual:c.actual})),blocked:rows.filter(c=>c.status==='BLOCKED').map(c=>({id:c.id,title:c.title,reason:c.actual}))},null,2));
console.log(JSON.stringify({totals,total:rows.length,filesRead:inventory.length},null,2));
