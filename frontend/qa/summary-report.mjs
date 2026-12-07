import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import pg from 'pg';
import { config } from 'dotenv';
const root=fileURLToPath(new URL('../../',import.meta.url)),out=path.join(root,'qa-results');
const s=JSON.parse(readFileSync(path.join(out,'summary.json'),'utf8'));
const cases=JSON.parse(readFileSync(path.join(out,'cases-raw.json'),'utf8'));
const manifest=JSON.parse(readFileSync(path.join(out,'test-data-manifest.json'),'utf8'));
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
config({path:path.join(root,'.env'),quiet:true});
const url=new URL(process.env.TEST_DATABASE_URL);
if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.pathname!=='/hotel_test')throw new Error('Refusing unexpected administration database');
const client=new pg.Client({connectionString:url.toString()});await client.connect();
let cleanup;
try{const r=await client.query('SELECT datname FROM pg_database WHERE datname=$1',[manifest.databaseName]);cleanup={database:manifest.databaseName,removed:r.rowCount===0};}finally{await client.end();}
const hasGit=existsSync(path.join(root,'.git'));
const businessChanges=hasGit ? execFileSync('git',['diff','HEAD','--name-only','--','src','frontend/src','prisma','package.json','frontend/package.json','frontend/playwright.config.ts'],{cwd:root,encoding:'utf8'}).trim() : null;
const environment={node:process.version,playwright:JSON.parse(readFileSync(path.join(root,'frontend/node_modules/@playwright/test/package.json'),'utf8')).version,os:process.platform,cleanup,businessChanges:businessChanges===null?null:businessChanges?businessChanges.split('\n'):[],api:'http://127.0.0.1:3301/api',web:'http://localhost:5174',nodeEnv:'test',authRateLimit:1000,authRateTtlMs:60000,payos:'Disabled: no simulated provider or external payment calls',timezone:'Asia/Bangkok'};
writeFileSync(path.join(out,'environment.json'),JSON.stringify(environment,null,2));
const find=t=>cases.find(c=>c.title.includes(t))?.id||'';
const coverage=[
 ['Xác thực và hồ sơ','Đăng ký, login/logout, email trùng, sai mật khẩu, khóa tài khoản, hết hạn/khôi phục phiên, sửa tên/điện thoại, chống nâng quyền','auth; business'],
 ['Phòng và tìm kiếm','Danh sách/chi tiết; ngày sai/thứ tự/ngày nhuận; sức chứa 1/4/5; int32; phân trang; responsive 320/390/768/1440px','guest; business'],
 ['Booking khách','Tạo qua UI, hủy, sở hữu, phân trang, xung đột thực tế, hạn mức giữ phòng, từ chối giá/userId client gửi','guest; business'],
 ['Lễ tân','Dashboard, lọc, tìm khách, tạo hồ sơ, walk-in, confirm/check-in; phòng bẩn/chưa tới ngày; cạnh tranh cùng phòng','front-desk; reception; operations'],
 ['Gia hạn/chuyển phòng','Báo giá, token sai, gửi lặp, lịch trùng, chuyển phòng, lịch sử, phòng cũ DIRTY, xác nhận qua UI','business; operations'],
 ['Dịch vụ','Nhiều dịch vụ; số lượng sai/biên; trùng service; giới hạn tiền NUMERIC; hủy/hoàn thành; ghi nợ; thu/giao tiền mặt; bắt buộc hoàn tiền','guest; reception; business; operations'],
 ['Hóa đơn/thanh toán','Chặn hóa đơn khi đơn chưa xử lý; cộng tiền chính xác; idempotency đúng/sai; thu dư/đồng thời; mất mạng/phản hồi đã commit; số dư 0 mới checkout','reception; business'],
 ['Buồng phòng','TODO→IN_PROGRESS→DONE; nhân viên hợp lệ; quyền theo assignee; xung đột; tạo trùng; checkout sinh task/DIRTY; dọn xong CLEAN','housekeeping'],
 ['Tình trạng phòng','Bảo trì, loại khỏi availability, dữ liệu cũ, phục hồi, khách không được cập nhật','operations'],
 ['Doanh thu','API thật; khoảng 1/366/367 ngày; ngày sai/đảo; thu/hoàn thành hai dòng đối ứng; UI đổi kỳ','auth; business; operations'],
 ['Quyền và sở hữu','4 vai trò; UI 403; API 401/403; khách khác nhận 404 cho booking/order/invoice/chi phí/lịch sử/payment-state','auth; reception; housekeeping; operations'],
 ['Giao diện/ngôn ngữ','VI/EN theo route và 4 vai trò; reload/mobile; 404; keyboard; ảnh tải thật; calendar chỉ đọc; offline thật','i18n; kamra; auth'],
 ['payOS/background','Đã chạy nhánh thiếu cấu hình 503. Hai ca giao dịch ngoài và một ca background BLOCKED','business'],
];
const failed=s.failures.length?`<p>Còn ${s.failures.length} ca FAIL; cần xem bằng chứng trước khi kết luận lỗi sản phẩm.</p><ul>${s.failures.map(f=>`<li><b>${f.id} – ${esc(f.title)}</b><pre>${esc(f.actual)}</pre></li>`).join('')}</ul>`:'<p>Không còn ca FAIL ở lần chạy cuối. Chưa phát hiện lỗi nghiệp vụ được xác nhận trong các ca đã thực thi. Kết quả này không chứng minh hệ thống không còn lỗi ngoài phạm vi kiểm thử.</p>';
const commands=['cd frontend','npx playwright test --config qa/playwright.config.ts','node qa/export-report.mjs','node qa/summary-report.mjs','npx playwright show-report ../qa-results/playwright-report'].join('\n');
const html=`<!doctype html><html lang="vi"><meta charset="utf-8"><title>Báo cáo QA – Hotel CK</title><style>body{font:16px/1.6 system-ui;max-width:1120px;margin:32px auto;padding:0 24px;color:#243447}h1,h2{color:#143c55}h1{font-size:30px}h2{margin-top:32px;font-size:22px}table{border-collapse:collapse;width:100%;font-size:14px}th,td{border:1px solid #ccd6df;padding:12px;vertical-align:top;text-align:left}th{background:#eaf0f5}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f3f6f8;padding:16px}a{color:#175cd3}.metrics{font-size:23px;padding:18px;background:#eaf5ef;border-radius:10px}code{background:#eff3f6;padding:2px 5px}</style>
<h1>Báo cáo kiểm thử tự động Hotel CK</h1>
<p>${esc(new Date(s.start).toLocaleString('vi-VN',{timeZone:'Asia/Bangkok'}))}, Asia/Bangkok. Thời lượng lần chạy cuối: ${(s.durationMs/60000).toFixed(1)} phút.</p>
<p class="metrics">${s.total} Test Case · ${s.totals.PASS} PASS · ${s.totals.FAIL} FAIL · ${s.totals.BLOCKED} BLOCKED</p>
<p><a href="playwright-report/index.html">HTML Playwright</a> · <a href="test-cases.html">Bảng Test Case có tìm kiếm</a> · <a href="test-cases.csv">CSV đầy đủ 8 trường</a> · <a href="results.json">Kết quả gốc</a> · <a href="environment.json">Môi trường và dọn dữ liệu</a></p>
<h2>Kiến trúc và chức năng thực tế</h2>
<p>React 19 + Vite, React Router và TanStack Query gọi REST API NestJS 12. AppModule kết nối PostgreSQL qua Prisma/pg. ValidationPipe từ chối field ngoài DTO; JWT guard kiểm tra tài khoản hiện tại; RolesGuard áp dụng quyền; truy vấn khách giới hạn theo chủ sở hữu. PostgreSQL giữ snapshot giá, khóa và trigger để kiểm soát trạng thái, đặt trùng, số dư và đồng thời.</p>
<p>Đã kiểm kê backend, frontend, schema Prisma, migrations, scripts và test: <b>${s.filesRead} tệp / ${s.sourceLines.toLocaleString('vi-VN')} dòng</b>. <a href="source-inventory.json">Inventory</a> lưu đường dẫn, SHA-256, khai báo và ràng buộc. Đây là kiểm kê mã, không phải chỉ số statement/branch coverage.</p>
<table><tr><th>Vai trò</th><th>Chức năng</th></tr><tr><td>GUEST</td><td>Tìm phòng; đặt/hủy booking của mình; chi phí; dịch vụ; hồ sơ; yêu cầu checkout.</td></tr><tr><td>RECEPTIONIST</td><td>Booking/walk-in/khách hàng; nhận/trả/gia hạn/chuyển phòng; dịch vụ; hóa đơn/thu tiền; doanh thu; điều phối buồng phòng.</td></tr><tr><td>HOUSEKEEPING</td><td>Xem công việc được giao, tiến hành dọn; không điều phối tài chính hoặc việc người khác.</td></tr><tr><td>ADMIN</td><td>Workspace quản trị có thao tác lễ tân, doanh thu, điều phối buồng phòng. Route ComingSoon không được coi là CRUD đã triển khai.</td></tr></table>
<h2>Thiết kế và phạm vi Test Case</h2>
<p>Gồm thành công, lỗi thực tế, dữ liệu sai, giá trị biên, phân quyền/sở hữu, chuyển trạng thái, tính tiền và tranh chấp đồng thời. Tái sử dụng 74 ca từ 9 suite gốc không giả lập dữ liệu HTTP; bổ sung ${s.total-74} ca QA, gồm ${s.totals.BLOCKED} BLOCKED. Ca API dùng Playwright APIRequestContext; ca UI chạy Chrome thật.</p>
<table><tr><th>Phân hệ</th><th>Xác minh</th><th>Suite</th></tr>${coverage.map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>
<h2>Môi trường, dữ liệu và minh chứng</h2>
<p>Node ${esc(environment.node)}, Playwright ${esc(environment.playwright)}, Windows + Google Chrome. API 3301, frontend 5174. NestFactory chạy AppModule và middleware gốc. Không sửa/override service nghiệp vụ; không dùng route.fulfill hoặc provider payOS mô phỏng trong các ca được tính kết quả.</p>
<p>Mỗi lần chạy tạo database riêng <code>${esc(manifest.databaseName)}</code>, áp dụng migrations gốc, xác minh tên trước seed. Dữ liệu có kiểm soát được ghi thật vào PostgreSQL riêng và xử lý qua API thật; email @frontend-test.invalid, không dùng dữ liệu khách thật. <a href="test-data-manifest.json">Manifest bỏ mật khẩu</a> lưu fixture. Không mô phỏng xác nhận ngân hàng.</p>
<p>Chụp ảnh mọi ca có page, thêm ảnh báo giá gia hạn. Ca lỗi có screenshot/trace/video; ca API lưu JSON phản hồi. Minh chứng được liên kết từng hàng Test Case và trong Playwright HTML. Lịch sử chẩn đoán nằm trong thư mục qa-history cạnh kết quả cuối.</p>
<p>AUTH_RATE_LIMIT=1000, TTL=60000 ms để chạy cùng localhost. ${find('AUTH RATE LIMIT')} thực sự chạm ngưỡng, nhận 429/Retry-After và kiểm tra X-Forwarded-For không vượt hạn mức. Không tuyên bố đã chạy ngưỡng production mặc định 5. NODE_ENV=test tắt background sweep như mã gốc. retries=0.</p>
<p><b>Sau chạy:</b> database ${cleanup.removed?'đã được xóa':'VẪN CÒN – xem teardown'}; đối chiếu Git ${businessChanges===null?'không khả dụng trong bản sao mã nguồn':businessChanges?'có thay đổi: '+esc(businessChanges):'không có thay đổi'}.</p>
<h2>Lỗi, nguyên nhân và đề xuất</h2>${failed}
<table><tr><th>Mã</th><th>Vấn đề thiết lập/test</th><th>Nguyên nhân và xử lý</th></tr>
<tr><td>QA-H01</td><td>Browser context không tạo được ở lượt thiết lập.</td><td>Thiếu ffmpeg-1013 để ghi video. Đã cài npx playwright install ffmpeg và chạy lại.</td></tr>
<tr><td>QA-H02</td><td>Test cũ mong 2 phòng, nhận 26.</td><td>Fixture QA dùng chung loại phòng cũ. Đã tạo loại QA riêng; không sửa logic tìm phòng hoặc assertion suite gốc.</td></tr>
<tr><td>QA-H03</td><td>Assertion ban đầu đòi từ chối mật khẩu 1 ký tự.</td><td>Giả định test sai: UI và RegisterDto hiện cho phép tối thiểu 1 ký tự. Đã sửa test biên 0/1 theo contract.</td></tr>
<tr><td>QA-H04</td><td>Locator sau hoàn tiền không tìm thấy “Đã hủy”.</td><td>Nhãn thật là “Đã hủy · Đã hoàn tiền”. Đã sửa locator để xác minh đủ hai trạng thái.</td></tr></table>
<p><b>Đề xuất bảo mật:</b> ${find('mật khẩu tối thiểu')} xác nhận API chấp nhận mật khẩu 1 ký tự theo contract hiện tại. Nên thống nhất độ dài tối thiểu đủ mạnh ở UI/API và kiểm tra mật khẩu phổ biến. Đây là đề xuất tăng cường, không gán FAIL trái đặc tả hiện có. Mã: src/auth/dto/register.dto.ts và frontend/src/features/auth/contracts.ts.</p>
<p><b>Giá gia hạn:</b> Tiền phát sinh tính theo giá mỗi đêm của phòng. Khi chuyển phòng, các đêm gia hạn mới tính theo giá phòng thay thế.</p>
<h2>BLOCKED và giới hạn</h2><table><tr><th>ID</th><th>Ca</th><th>Lý do</th></tr>${s.blocked.map(c=>`<tr><td>${c.id}</td><td>${esc(c.title)}</td><td>${esc(c.reason)}</td></tr>`).join('')}</table>
<p>Không gọi ngân hàng thật hoặc dùng provider giả để báo PASS. Nhánh thiếu cấu hình 503/không ghi nhận tiền được chạy riêng. Suite cũ dùng route.fulfill/provider giả (release/revenue/ready-rooms/qa-fixes/qa-audit) không được cộng vào kết quả. Đã chạy Chrome/Windows; chưa chứng nhận Firefox/WebKit, tải, triển khai public, email/SMS ngoài hoặc toàn bộ lịch trình production.</p>
<h2>Chạy lại</h2><pre>${esc(commands)}</pre><p>Thiết lập/bảo trì: frontend/qa/HUONG-DAN.txt. Cấu hình tự tạo môi trường và tự chạy server; không cần thao tác kiểm thử thủ công.</p></html>`;
writeFileSync(path.join(out,'BAO-CAO-QA.html'),html);
console.log(JSON.stringify({cleanup,businessChanges:environment.businessChanges,report:path.join(out,'BAO-CAO-QA.html')},null,2));
