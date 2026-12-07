import { test,expect,type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import {fixtures,login,hotelDay,addDays,authHeaders,staffBooking,apiBase,assertFits} from './fixtures';
async function findRoom(page:Page,index:number,start=hotelDay()){
 await page.getByRole('link',{name:'Đặt phòng mới',exact:true}).first().click();
 await expect(page.getByRole('button',{name:'Thoát chế độ',exact:true})).toBeVisible();
 await page.locator('.today-room').filter({hasText:fixtures().counterRooms[index].roomNumber}).click();
 const dialog=page.getByRole('dialog').filter({has:page.getByRole('button',{name:'Xem lại & Xác nhận',exact:true})});
 await expect(dialog).toBeVisible();
 const checkIn=dialog.getByLabel('Ngày nhận phòng',{exact:true});
 if (await checkIn.inputValue() !== start) await checkIn.fill(start);
 await expect(checkIn).toHaveValue(start);
 await dialog.getByLabel('Ngày trả phòng',{exact:true}).fill(addDays(start,2));
 return dialog;
}
async function existingGuest(page:Page){await page.getByLabel('Tìm kiếm khách hàng',{exact:true}).fill(fixtures().users.guest.email);await page.getByRole('button').filter({hasText:fixtures().users.guest.email}).click();}
async function review(page:Page){await page.getByRole('button',{name:'Xem lại & Xác nhận',exact:true}).click();const d=page.getByRole('dialog',{name:'Xác nhận tạo booking',exact:true});await expect(d).toContainText('1.300.000 ₫');await d.getByRole('checkbox').check();return d;}
async function confirm(page:Page){const d=await review(page);const response=page.waitForResponse(r=>r.url()===apiBase+'/front-desk/walk-in'&&r.request().method()==='POST');await d.getByRole('button',{name:'Xác nhận tạo booking',exact:true}).click({clickCount:2});const r=await response;expect(r.status()).toBe(201);const b=await r.json();expect(b.totalRoomAmount).toBe('1300000.00');await expect(page.getByRole('dialog')).not.toBeVisible();return b;}
test('walk-in links an existing guest, shows quote, creates once, confirms and checks in',async({page,request})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await login(page,'reception');await findRoom(page,0);await existingGuest(page);
 let writes=0;page.on('request',r=>{if(r.url()===apiBase+'/front-desk/walk-in'&&r.method()==='POST')writes++;});const b=await confirm(page);expect(b.userId).toBe(fixtures().users.guest.id);expect(b.status).toBe('CHECKED_IN');expect(writes).toBe(1);
 const headers=await authHeaders(request);const state=await request.get(apiBase+`/bookings/${b.id}/payment-state`,{headers});expect((await state.json()).paid).toBe(true);
 await page.goto('/reception/bookings/'+b.id);expect(b.customer.email).toBe(fixtures().users.guest.email);await expect(page.locator('[data-booking-id]')).toContainText(new RegExp(fixtures().users.guest.fullName,'i'));await expect(page.getByText('Đang lưu trú',{exact:true}).first()).toBeVisible();
 await page.goto('/reception');const card=page.locator('.today-room').filter({hasText:fixtures().counterRooms[0].roomNumber});await expect(card).toContainText('ĐANG Ở');await card.click();await expect(page.getByRole('dialog')).toContainText(b.reference);await expect(page.getByRole('dialog')).toContainText(new RegExp(b.customer.fullName,'i'));await page.keyboard.press('Escape');await assertFits(page);await page.screenshot({path:'../.local/front-desk-board-mobile.png'});expect(errors).toEqual([]);
});
test('walk-in creates a real customer profile and server search finds its booking',async({page})=>{
 await login(page,'reception');await findRoom(page,1,addDays(hotelDay(),2));await page.getByRole('button',{name:'Tạo hồ sơ mới',exact:true}).click();
 const name='Khách tại quầy '+randomUUID().slice(0,8),email=randomUUID()+'@frontend-test.invalid';await page.getByLabel(/^Họ và tên khách/).fill(name);await page.getByLabel(/^Số điện thoại/).fill('09'+Date.now().toString().slice(-8));
 await page.getByRole('button',{name:'Xem lại & Xác nhận',exact:true}).click();await expect(page.getByRole('dialog',{name:'Xác nhận tạo booking',exact:true})).toBeVisible();await page.keyboard.press('Escape');await page.getByLabel('Địa chỉ Email (không bắt buộc)',{exact:true}).fill('invalid-email');await page.getByRole('button',{name:'Xem lại & Xác nhận',exact:true}).click();await expect(page.getByRole('alert').first()).toContainText('email hợp lệ');await page.getByLabel('Địa chỉ Email (không bắt buộc)',{exact:true}).fill(email);
 const b=await confirm(page);expect(b.customer.fullName).toBe(name);expect(b.status).toBe('CONFIRMED');expect(b).not.toHaveProperty('accessToken');
 await page.goto('/reception/bookings');await page.getByLabel('Tìm booking hoặc khách').fill(email);await page.getByRole('button',{name:'Tìm kiếm',exact:true}).click();await expect(page.locator('tbody tr')).toHaveCount(1);await expect(page.locator('tbody')).toContainText(b.reference);await expect(page.locator('tbody')).toContainText(new RegExp(name,'i'));
 await page.getByLabel('Tìm booking hoặc khách').fill('no-result-'+randomUUID());await page.getByRole('button',{name:'Tìm kiếm',exact:true}).click();await expect(page.getByRole('heading',{name:'Chưa có booking phù hợp'})).toBeVisible();
});
test('walk-in reports an existing profile and dirty-room check-in is rejected without changing the booking',async({page,request})=>{
 await login(page,'reception');await findRoom(page,2);await page.getByRole('button',{name:'Tạo hồ sơ mới',exact:true}).click();await page.getByLabel(/^Họ và tên khách/).fill('Existing customer');await page.getByLabel(/^Số điện thoại/).fill('09'+Date.now().toString().slice(-8));await page.getByLabel('Địa chỉ Email (không bắt buộc)',{exact:true}).fill(fixtures().users.guest.email);
 const d=await review(page),wait=page.waitForResponse(r=>r.url()===apiBase+'/front-desk/walk-in'&&r.request().method()==='POST');await d.getByRole('button',{name:'Xác nhận tạo booking',exact:true}).click();expect((await wait).status()).toBe(409);await expect(d.getByRole('alert')).toContainText('Khách đã có hồ sơ');await expect(d.getByRole('button',{name:'Xác nhận tạo booking',exact:true})).toBeDisabled();await page.keyboard.press('Escape');await page.keyboard.press('Escape');
 const b=await staffBooking(request,fixtures().counterRooms[2].id),headers=await authHeaders(request);expect((await request.patch(apiBase+`/bookings/${b.id}/confirm`,{headers})).status()).toBe(200);expect((await request.post(apiBase+'/housekeeping/tasks',{headers,data:{roomId:fixtures().counterRooms[2].id,notes:'Dirty room check-in test'}})).status()).toBe(201);
 await page.goto('/reception/bookings/'+b.id);await page.getByRole('button',{name:'Nhận phòng',exact:true}).click();await expect(page.getByRole('alert')).toContainText('chưa dọn xong');expect((await request.patch(apiBase+`/bookings/${b.id}/check-in`,{headers})).status()).toBe(409);expect((await (await request.get(apiBase+'/bookings/'+b.id,{headers})).json()).status).toBe('CONFIRMED');
});
