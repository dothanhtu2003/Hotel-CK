import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fixtures,authHeaders,apiBase,staffBooking,login,addDays } from '../../tests/fixtures';
const rooms=()=>JSON.parse(readFileSync(new URL('../../../.local/frontend-e2e-fixtures.json',import.meta.url),'utf8')).qaRooms;

test('TÌNH TRẠNG PHÒNG | bảo trì, loại khỏi tìm kiếm, xung đột dữ liệu cũ và mở lại',async({request,page})=>{
 const h=await authHeaders(request),id=rooms()[8].id;
 const data={condition:'MAINTENANCE',expectedOperationalStatus:'ACTIVE',expectedHousekeepingStatus:'CLEAN',note:'QA bảo trì'};
 const r=await request.patch(`${apiBase}/front-desk/rooms/${id}/condition`,{headers:h,data});expect(r.status()).toBe(200);
 expect((await request.patch(`${apiBase}/front-desk/rooms/${id}/condition`,{headers:h,data})).status()).toBe(409);
 const found=await request.get(`${apiBase}/rooms/available?checkIn=2045-01-01&checkOut=2045-01-02&guests=1`);expect((await found.json()).data.some((x:{id:string})=>x.id===id)).toBe(false);
 const g=await authHeaders(request,'guest');expect((await request.patch(`${apiBase}/front-desk/rooms/${id}/condition`,{headers:g,data})).status()).toBe(403);
 const restored=await request.patch(`${apiBase}/front-desk/rooms/${id}/condition`,{headers:h,data:{...data,condition:'CLEAN',expectedOperationalStatus:'OUT_OF_SERVICE'}});expect(restored.status()).toBe(200);
 await login(page,'reception');await page.goto('/reception/rooms');await expect(page.getByRole('heading',{level:1})).toBeVisible();
});

test('DỊCH VỤ TẠI QUẦY | xác minh thu, giao hàng, hoàn tiền bắt buộc và doanh thu âm',async({request,page})=>{
 const b=await staffBooking(request,rooms()[9].id),h=await authHeaders(request),g=await authHeaders(request,'guest');
 expect((await request.patch(`${apiBase}/bookings/${b.id}/check-in`,{headers:h})).status()).toBe(200);
 const created=await request.post(apiBase+'/service-orders',{headers:g,data:{bookingId:b.id,requestedPaymentMethod:'CASH',requestId:randomUUID(),items:[{serviceId:fixtures().services[0].id,quantity:2}]}});expect(created.status()).toBe(201);const order=await created.json(),url=`${apiBase}/service-orders/${order.id}`;
 expect((await request.patch(url+'/deliver',{headers:h})).status()).toBe(409);
 expect((await request.patch(url+'/collect-and-deliver',{headers:h,data:{settlement:'CASH',expectedAmount:'90000.50'}})).status()).toBe(400);
 expect((await request.patch(url+'/collect-and-deliver',{headers:h,data:{settlement:'CASH',paymentVerified:true,expectedAmount:'1.00'}})).status()).toBe(409);
 const paid=await request.patch(url+'/collect-and-deliver',{headers:h,data:{settlement:'CASH',paymentVerified:true,expectedAmount:'90000.50'}});expect(paid.status()).toBe(200);const p=await paid.json();expect(p.deliveredAt).toBeTruthy();expect(p.paidAt).toBeTruthy();
 expect((await request.patch(url+'/cancel',{headers:h,data:{}})).status()).toBe(409);
 const refund=await request.patch(url+'/cancel',{headers:h,data:{refundConfirmed:true}});expect(refund.status()).toBe(200);expect((await refund.json()).refundedAt).toBeTruthy();
 const now=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const revenue=await request.get(`${apiBase}/revenue?from=${now}&to=${now}`,{headers:h});expect(revenue.status()).toBe(200);const rows=(await revenue.json()).transactions.filter((x:{bookingId:string})=>x.bookingId===b.id);expect(rows.map((x:{amount:string})=>x.amount).sort()).toEqual(['-90000.50','90000.50']);
 await login(page,'reception');await page.goto('/reception/service-orders/'+order.id);await expect(page.getByText('Đã hủy · Đã hoàn tiền',{exact:true}).first()).toBeVisible();
});

test('SỞ HỮU | khách khác không đọc được booking, đơn, hóa đơn, chi phí và lịch sử',async({request})=>{
 const b=await staffBooking(request,rooms()[10].id),h=await authHeaders(request),g=await authHeaders(request,'guest');expect((await request.patch(`${apiBase}/bookings/${b.id}/check-in`,{headers:h})).status()).toBe(200);
 const o=await request.post(apiBase+'/service-orders',{headers:g,data:{bookingId:b.id,items:[{serviceId:fixtures().services[0].id,quantity:1}]}});expect(o.status()).toBe(201);const order=await o.json();expect((await request.patch(`${apiBase}/service-orders/${order.id}/complete`,{headers:h})).status()).toBe(200);
 const ir=await request.post(`${apiBase}/bookings/${b.id}/invoice`,{headers:h});expect(ir.status()).toBe(201);const inv=await ir.json();
 const email=randomUUID()+'@frontend-test.invalid';expect((await request.post(apiBase+'/auth/register',{data:{fullName:'QA Other Owner',email,password:fixtures().password}})).status()).toBe(201);
 const lr=await request.post(apiBase+'/auth/login',{data:{email,password:fixtures().password}});expect(lr.status()).toBe(200);const other={Authorization:'Bearer '+(await lr.json()).accessToken};
 for(const path of [`/bookings/${b.id}`,`/bookings/${b.id}/billing-preview`,`/bookings/${b.id}/invoice`,`/bookings/${b.id}/stay-history`,`/bookings/${b.id}/payment-state`,`/service-orders/${order.id}`,`/invoices/${inv.id}`]){const r=await request.get(apiBase+path,{headers:other});await test.info().attach(path,{body:await r.body(),contentType:'application/json'});expect(r.status()).toBe(404);}
});

test('ĐẶT PHÒNG ĐỒNG THỜI | một thành công, một xung đột và không có bản ghi dư',async({request})=>{
 const h=await authHeaders(request),data={roomId:rooms()[11].id,customerId:fixtures().users.guest.id,checkIn:'2046-09-01',checkOut:'2046-09-02',guests:2,receiveNow:false};
 const rs=await Promise.all([1,2].map(()=>request.post(apiBase+'/front-desk/walk-in',{headers:h,data})));expect(rs.map(r=>r.status()).sort()).toEqual([201,409]);
 const found=await request.get(apiBase+'/front-desk/bookings?q='+rooms()[11].roomNumber,{headers:h});expect(found.status()).toBe(200);expect((await found.json()).meta.total).toBe(1);
});

test('GIA HẠN TRÊN TRÌNH DUYỆT | chọn phòng đang ở, xem báo giá và xác nhận',async({request,page})=>{
 const b=await staffBooking(request,rooms()[12].id),h=await authHeaders(request);
 expect((await request.patch(`${apiBase}/bookings/${b.id}/check-in`,{headers:h})).status()).toBe(200);
 await login(page,'reception');
 await page.locator('.today-room').filter({hasText:rooms()[12].roomNumber}).click();
 await page.getByRole('dialog').getByRole('button',{name:'Gia hạn',exact:true}).click();
 const dialog=page.getByRole('dialog');await dialog.getByLabel('Ngày trả mới',{exact:true}).fill(addDays(b.checkOut,1));
 await dialog.getByRole('button',{name:'Kiểm tra phòng',exact:true}).click();
 await expect(dialog).toContainText('650.000,25');
 await test.info().attach('Báo giá gia hạn thực tế',{body:await page.screenshot(),contentType:'image/png'});
 const changed=page.waitForResponse(r=>r.url()===`${apiBase}/bookings/${b.id}/extend`&&r.request().method()==='PATCH');
 await dialog.getByRole('button',{name:'Xác nhận gia hạn',exact:true}).click();expect((await changed).status()).toBe(200);await expect(dialog).toHaveCount(0);
 const final=await request.get(`${apiBase}/bookings/${b.id}`,{headers:h});expect((await final.json()).checkOut).toBe(addDays(b.checkOut,1));
});

test('AUTH RATE LIMIT | ngưỡng cấu hình, Retry-After và không tin X-Forwarded-For',async({request})=>{
 test.setTimeout(90000);
 const data={email:'invalid',password:''};
 let r=await request.post(apiBase+'/auth/login',{data});
 const remaining=Number(r.headers()['x-ratelimit-remaining']);
 expect(r.headers()['x-ratelimit-limit']).toBe('1000');expect(Number.isFinite(remaining)).toBe(true);
 // Malformed payloads avoid Argon2; requests pass the real global limiter.
 for(let i=0;i<remaining;i++) {r=await request.post(apiBase+'/auth/login',{data});expect(r.status()).toBe(400);}
 r=await request.post(apiBase+'/auth/login',{headers:{'X-Forwarded-For':'203.0.113.9'},data});expect(r.status()).toBe(429);expect(Number(r.headers()['retry-after'])).toBeGreaterThan(0);
 // Allow the bucket to expire before the existing browser suites authenticate.
 const waitMs=Number(r.headers()['retry-after'])*1000+100;
 await new Promise(resolve=>setTimeout(resolve,waitMs));
});
