import { test, expect, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fixtures, authHeaders, apiBase, addDays, staffBooking, login } from '../../tests/fixtures';

const rooms = () => JSON.parse(readFileSync(new URL('../../../.local/frontend-e2e-fixtures.json', import.meta.url), 'utf8')).qaRooms;
// This path is relative to qa/tests; fixtures remain exclusively in the owned DB.
async function stay(request: APIRequestContext, index: number) {
  const b = await staffBooking(request, rooms()[index].id), headers = await authHeaders(request);
  expect((await request.patch(`${apiBase}/bookings/${b.id}/check-in`, { headers })).status()).toBe(200);
  return { b, headers };
}
async function evidence(response: import('@playwright/test').APIResponse) {
  const body = await response.text();
  await test.info().attach('Phản hồi API thực tế', { body: JSON.stringify({ url: response.url(), status: response.status(), body }, null, 2), contentType: 'application/json' });
}

for (const [label, query, expected] of [
  ['khách tối thiểu 1', 'guests=1', 200], ['khách bằng sức chứa 4', 'guests=4', 200],
  ['khách vượt sức chứa 5', 'guests=5', 200], ['khách bằng 0', 'guests=0', 400],
  ['khách âm', 'guests=-1', 400], ['khách thập phân', 'guests=1.5', 400],
  ['khách vượt int32', 'guests=2147483648', 400], ['khách không phải số', 'guests=abc', 400],
  ['ngày không tồn tại', 'guests=1&checkIn=2040-02-30', 400],
  ['ngày trả bằng ngày nhận', 'guests=1&checkOut=2040-01-01', 400],
  ['ngày trả trước ngày nhận', 'guests=1&checkOut=2039-12-31', 400],
  ['năm nhuận hợp lệ', 'guests=1&checkIn=2040-02-29&checkOut=2040-03-01', 200],
] as const) test(`BIÊN PHÒNG | ${label}`, async ({ request }) => {
  const params = new URLSearchParams('checkIn=2040-01-01&checkOut=2040-01-02');
  for (const [k,v] of new URLSearchParams(query)) params.set(k,v);
  params.set('roomTypeId', fixtures().roomType.id);
  const r = await test.step('Gửi tìm phòng với dữ liệu biên', () => request.get(`${apiBase}/rooms/available?${params}`));
  await evidence(r); expect(r.status()).toBe(expected);
  if(expected===200) { const data=await r.json(); expect(data.nights).toBe(1); if(query==='guests=5') expect(data.data).toEqual([]); else expect(data.data.length).toBeGreaterThan(0); }
});

for(const [query,status] of [['page=0',400],['page=1&pageSize=1',200],['pageSize=100',200],['pageSize=101',400],['page=1000001',400],['page=1.5',400]] as const)
  test(`PHÂN TRANG | ${query}`,async({request})=>{const r=await request.get(`${apiBase}/rooms?${query}`);await evidence(r);expect(r.status()).toBe(status);});

for(const [role,endpoint,status] of [
  ['guest','/front-desk/dashboard',403], ['housekeeping','/front-desk/dashboard',403],
  ['reception','/front-desk/dashboard',200], ['admin','/front-desk/dashboard',200],
  ['guest','/revenue?from=2026-01-01&to=2026-01-01',403], ['housekeeping','/revenue?from=2026-01-01&to=2026-01-01',403],
  ['reception','/revenue?from=2026-01-01&to=2026-01-01',200], ['admin','/revenue?from=2026-01-01&to=2026-01-01',200],
  ['guest','/housekeeping/tasks',403], ['housekeeping','/housekeeping/tasks',200], ['reception','/housekeeping/tasks',200], ['admin','/housekeeping/tasks',200],
  ['guest','/bookings/my',200], ['reception','/bookings/my',403], ['housekeeping','/bookings/my',403], ['admin','/bookings/my',403],
] as const) test(`PHÂN QUYỀN | ${role} GET ${endpoint}`,async({request})=>{const headers=await authHeaders(request,role),r=await request.get(apiBase+endpoint,{headers});await evidence(r);expect(r.status()).toBe(status);});

for(const [from,to,status] of [['2026-01-01','2026-01-01',200],['2026-01-01','2027-01-01',200],['2026-01-01','2027-01-02',400],['2026-02-30','2026-03-01',400],['2026-01-02','2026-01-01',400]] as const)
 test(`DOANH THU | ${from} → ${to}`,async({request})=>{const r=await request.get(`${apiBase}/revenue?from=${from}&to=${to}`,{headers:await authHeaders(request)});await evidence(r);expect(r.status()).toBe(status);});

test('HỒ SƠ | giới hạn tên 1/120/121, số điện thoại và chống nâng quyền',async({request})=>{
 const h=await authHeaders(request,'guest');
 for(const [data,status] of [[{fullName:'Q'},200],[{fullName:'Q'.repeat(120)},200],[{fullName:'Q'.repeat(121)},400],[{fullName:'   '},400],[{phone:'abc'},400],[{phone:null},200],[{role:'ADMIN'},400],[{},400]] as const){const r=await request.patch(apiBase+'/users/me',{headers:h,data});await evidence(r);expect(r.status()).toBe(status);}
 expect((await request.patch(apiBase+'/users/me',{headers:h,data:{fullName:fixtures().users.guest.fullName}})).status()).toBe(200);
 const me=await request.get(apiBase+'/auth/me',{headers:h});expect((await me.json()).role).toBe('GUEST');
});

test('ĐĂNG KÝ | mật khẩu tối thiểu 1 ký tự theo contract hiện tại',async({request})=>{
 const r=await request.post(apiBase+'/auth/register',{data:{fullName:'QA Password Boundary',email:randomUUID()+'@frontend-test.invalid',password:'x'}});
 await evidence(r);expect(r.status()).toBe(201);
 const invalid=await request.post(apiBase+'/auth/register',{data:{fullName:'QA Password Boundary',email:randomUUID()+'@frontend-test.invalid',password:''}});
 await evidence(invalid);expect(invalid.status()).toBe(400);
});

test('ĐẶT PHÒNG | trùng lịch, giáp ranh và giữ nguyên số tiền',async({request})=>{
 const id=rooms()[0].id,b=await staffBooking(request,id,'2043-05-01','2043-05-03'),h=await authHeaders(request);
 expect(b.totalRoomAmount).toBe('1300000.50');
 const data={roomId:id,customerId:fixtures().users.guest.id,guests:4,receiveNow:false};
 const overlap=await request.post(apiBase+'/front-desk/walk-in',{headers:h,data:{...data,checkIn:'2043-05-02',checkOut:'2043-05-04'}});await evidence(overlap);expect(overlap.status()).toBe(409);
 const adjacent=await request.post(apiBase+'/front-desk/walk-in',{headers:h,data:{...data,checkIn:'2043-05-03',checkOut:'2043-05-04'}});await evidence(adjacent);expect(adjacent.status()).toBe(201);expect((await adjacent.json()).totalRoomAmount).toBe('650000.25');
});

test('GIA HẠN | báo giá, token sai, xác nhận, gửi lặp và lịch sử',async({request,page})=>{
 const {b,headers}=await stay(request,1),data={expectedCheckOut:b.checkOut,checkOut:addDays(b.checkOut,2)};
 const preview=await request.post(`${apiBase}/bookings/${b.id}/extension-preview`,{headers,data});await evidence(preview);expect(preview.status()).toBe(201);const quote=await preview.json();expect(quote.additionalAmount).toBe('1300000.50');
 const payload={...data,quoteToken:'0'.repeat(64),requestId:randomUUID()};expect((await request.patch(`${apiBase}/bookings/${b.id}/extend`,{headers,data:payload})).status()).toBe(409);
 payload.quoteToken=quote.quoteToken;
 for(let i=0;i<2;i++){const r=await request.patch(`${apiBase}/bookings/${b.id}/extend`,{headers,data:payload});await evidence(r);expect(r.status()).toBe(200);expect((await r.json()).totalRoomAmount).toBe('2600001.00');}
 const hist=await request.get(`${apiBase}/bookings/${b.id}/stay-history`,{headers});expect((await hist.json())).toHaveLength(1);
 expect((await request.post(`${apiBase}/bookings/${b.id}/extension-preview`,{headers:await authHeaders(request,'guest'),data})).status()).toBe(403);
 await login(page,'reception');await page.goto('/reception/bookings/'+b.id);await expect(page.locator('[data-booking-id]')).toContainText(b.reference);
});

test('CHUYỂN PHÒNG | gia hạn trùng lịch, chuyển sang phòng sẵn sàng, phòng cũ cần dọn',async({request})=>{
 const {b,headers}=await stay(request,2);await staffBooking(request,rooms()[2].id,b.checkOut,addDays(b.checkOut,2));
 const data={expectedCheckOut:b.checkOut,checkOut:addDays(b.checkOut,1)};
 const r=await request.post(`${apiBase}/bookings/${b.id}/extension-preview`,{headers,data});expect(r.status()).toBe(201);const q=await r.json();expect(q.conflict).not.toBeNull();expect(q.rooms.some((x:{id:string})=>x.id===rooms()[3].id)).toBe(true);
 const moved=await request.patch(`${apiBase}/bookings/${b.id}/extend`,{headers,data:{...data,targetRoomId:rooms()[3].id,quoteToken:q.quoteToken,requestId:randomUUID()}});await evidence(moved);expect(moved.status()).toBe(200);expect((await moved.json()).roomId).toBe(rooms()[3].id);
 const old=await request.get(apiBase+'/rooms/'+rooms()[2].id);expect((await old.json()).housekeepingStatus).toBe('DIRTY');
 expect((await (await request.get(`${apiBase}/bookings/${b.id}/stay-history`,{headers})).json())).toHaveLength(2);
});

test('YÊU CẦU TRẢ PHÒNG | chủ sở hữu, gửi lặp và danh sách lễ tân',async({request})=>{
 const {b,headers}=await stay(request,4),guest=await authHeaders(request,'guest');let stamp='';
 for(let i=0;i<2;i++){const r=await request.patch(`${apiBase}/bookings/${b.id}/request-checkout`,{headers:guest});expect(r.status()).toBe(200);const body=await r.json();expect(body.checkoutRequestedAt).toBeTruthy();if(stamp)expect(body.checkoutRequestedAt).toBe(stamp);stamp=body.checkoutRequestedAt;}
 const list=await request.get(apiBase+'/bookings/checkout-requests',{headers});await evidence(list);expect((await list.json()).some((x:{id:string})=>x.id===b.id)).toBe(true);
 expect((await request.patch(`${apiBase}/bookings/${b.id}/request-checkout`,{headers})).status()).toBe(403);
});

test('DỊCH VỤ | số lượng biên, trùng dịch vụ, UUID và đặt sau chốt hóa đơn',async({request})=>{
 const {b,headers}=await stay(request,5),guest=await authHeaders(request,'guest'),serviceId=fixtures().services[0].id;
 // int32 maximum is syntactically valid but its amount exceeds NUMERIC(14,2).
 for(const quantity of [0,-1,1.5,2147483647,2147483648]){const r=await request.post(apiBase+'/service-orders',{headers:guest,data:{bookingId:b.id,items:[{serviceId,quantity}]}});await evidence(r);expect(r.status()).toBe(400);}
 const maxQuantity=Number(99999999999999n/4500025n),maxCents=BigInt(maxQuantity)*4500025n;
 const maxOrder=await request.post(apiBase+'/service-orders',{headers:guest,data:{bookingId:b.id,items:[{serviceId,quantity:maxQuantity}]}});await evidence(maxOrder);expect(maxOrder.status()).toBe(201);const maxBody=await maxOrder.json();expect(maxBody.totalAmount).toBe(`${maxCents/100n}.${String(maxCents%100n).padStart(2,'0')}`);
 expect((await request.patch(`${apiBase}/service-orders/${maxBody.id}/cancel`,{headers})).status()).toBe(200);
 for(const items of [[],[{serviceId,quantity:1},{serviceId,quantity:2}],[{serviceId:'invalid',quantity:1}]])expect((await request.post(apiBase+'/service-orders',{headers:guest,data:{bookingId:b.id,items}})).status()).toBe(400);
 const r=await request.post(apiBase+'/service-orders',{headers:guest,data:{bookingId:b.id,items:[{serviceId,quantity:1}]}});expect(r.status()).toBe(201);const order=await r.json();expect(order.totalAmount).toBe('45000.25');
 expect((await request.post(`${apiBase}/bookings/${b.id}/invoice`,{headers})).status()).toBe(409);
 expect((await request.patch(`${apiBase}/service-orders/${order.id}/complete`,{headers})).status()).toBe(200);
 expect((await request.post(`${apiBase}/bookings/${b.id}/invoice`,{headers})).status()).toBe(201);
 const blocked=await request.post(apiBase+'/service-orders',{headers:guest,data:{bookingId:b.id,items:[{serviceId,quantity:1}]}});await evidence(blocked);expect(blocked.status()).toBe(409);
});

test('ĐẶT PHÒNG KHÔNG HỢP LỆ | quá sức chứa, ngày quá khứ, UUID và sửa giá từ client',async({request})=>{
 const headers=await authHeaders(request,'guest'),valid={roomId:rooms()[13].id,checkIn:'2047-07-01',checkOut:'2047-07-02',guests:1};
 for(const [patch,status] of [[{guests:5},400],[{guests:0},400],[{guests:1.5},400],[{checkIn:'2000-01-01',checkOut:'2000-01-02'},400],[{checkOut:'2047-07-01'},400],[{roomId:'invalid'},400],[{roomId:randomUUID()},404],[{totalRoomAmount:'1.00'},400],[{userId:fixtures().users.admin.id},400],[{status:'CHECKED_IN'},400]] as const){const r=await request.post(apiBase+'/bookings',{headers,data:{...valid,...patch}});await evidence(r);expect(r.status()).toBe(status);}
 const available=await request.get(`${apiBase}/rooms/available?checkIn=${valid.checkIn}&checkOut=${valid.checkOut}&guests=1`);expect((await available.json()).data.some((x:{id:string})=>x.id===valid.roomId)).toBe(true);
});

test('THU TIỀN | định dạng, khóa lặp khác nội dung, thu đồng thời và số dư',async({request,page})=>{
 const {b,headers}=await stay(request,6),issued=await request.post(`${apiBase}/bookings/${b.id}/invoice`,{headers});expect(issued.status()).toBe(201);const inv=await issued.json(),url=`${apiBase}/invoices/${inv.id}/payments`;
 for(const amount of ['-1','0','1e3','0.001','NaN','1000000000000',1]){const r=await request.post(url,{headers:{...headers,'Idempotency-Key':randomUUID()},data:{amount,method:'CASH'}});await evidence(r);expect(r.status()).toBe(400);}
 expect((await request.post(url,{headers,data:{amount:'1.00',method:'CASH'}})).status()).toBe(400);
 const key=randomUUID(),h={...headers,'Idempotency-Key':key};expect((await request.post(url,{headers:h,data:{amount:'1.00',method:'CASH'}})).status()).toBe(201);
 expect((await request.post(url,{headers:h,data:{amount:'2.00',method:'CASH'}})).status()).toBe(409);
 const remaining='1299999.50';const results=await Promise.all([1,2].map(()=>request.post(url,{headers:{...headers,'Idempotency-Key':randomUUID()},data:{amount:remaining,method:'BANK_TRANSFER'}})));expect(results.map(r=>r.status()).sort()).toEqual([201,409]);
 const final=await request.get(`${apiBase}/invoices/${inv.id}`,{headers});await evidence(final);const body=await final.json();expect(body.balance).toBe('0.00');expect(body.payments).toHaveLength(2);
 await login(page,'reception');await page.goto('/reception/invoices/'+inv.id);await expect(page.getByText('Đã thanh toán',{exact:true}).first()).toBeVisible();
});

test('PAYOS | thiếu cấu hình trả 503 và không ghi nhận tiền',async({request})=>{
 const b=await staffBooking(request,rooms()[7].id,'2044-06-01','2044-06-02'),headers=await authHeaders(request);
 const r=await request.post(`${apiBase}/bookings/${b.id}/payos/qr`,{headers});await evidence(r);expect(r.status()).toBe(503);
 const state=await request.get(`${apiBase}/bookings/${b.id}/payment-state`,{headers});expect((await state.json()).paidAmount).toBe('0.00');
});

for(const feature of ['thanh toán payOS thành công và webhook ngân hàng','hoàn tiền payOS và đối soát giao dịch đến muộn','hết hạn giữ phòng với tiến trình nền trong chế độ production'])
 test(`BLOCKED | ${feature}`,async()=>{test.skip(true,feature.includes('production')?'Môi trường NODE_ENV=test không chạy bộ quét nền; cần môi trường tương đương production riêng.':'Không có tài khoản sandbox/tiền kiểm thử được xác nhận; không dùng provider giả để báo PASS.');});
