import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import pg from 'pg';
import { expect, test, type Locator } from '@playwright/test';
import { addDays, apiBase, assertFits, authHeaders, fixtures, hotelDay, login } from './fixtures';

async function save(dialog: Locator) {
  await dialog.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(dialog).toBeHidden();
}

test('admin adds a room and changes rates for new reservations and service orders', async ({ page, request }) => {
  const suffix = randomUUID().slice(0, 8);
  const typeName = `Admin ${suffix}`;
  const roomNumber = `AD${suffix}`;
  const admin = await authHeaders(request, 'admin');
  const email = `admin-guest-${suffix}@frontend-test.invalid`;
  const password = fixtures().password;
  const registration = await request.post(`${apiBase}/auth/register`, { data: { email, password, fullName: 'Admin test guest' } });
  expect(registration.status()).toBe(201);
  const { id: customerId } = await registration.json();
  const session = await request.post(`${apiBase}/auth/login`, { data: { email, password } });
  expect(session.status()).toBe(200);
  const guest = { Authorization: `Bearer ${(await session.json()).accessToken}` };
  await login(page, 'admin');
  await page.getByRole('link', { name: 'Danh mục phòng', exact: true }).click();
  await page.getByRole('button', { name: 'Thêm loại phòng' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Loại phòng').fill(typeName);
  await dialog.getByLabel('Số khách tối đa').fill('3');
  await dialog.getByLabel('Số giường').fill('2');
  await dialog.getByLabel('Giá mỗi đêm (VND)').fill('510000');
  await save(dialog);
  const roomTypeCard = page.getByRole('article', { name: typeName, exact: true });
  await expect(roomTypeCard).toContainText('510.000');
  await expect(roomTypeCard).toContainText('Số giường');
  await assertFits(page);
  await page.setViewportSize({ width: 1440, height: 1000 });

  await page.getByRole('button', { name: 'Thêm phòng', exact: true }).click();
  await dialog.getByLabel('Số phòng').fill(roomNumber);
  await dialog.getByLabel('Tầng').fill('2');
  await dialog.getByLabel('Loại phòng').selectOption({ label: typeName });
  const created = page.waitForResponse(response => response.url() === `${apiBase}/admin/rooms` && response.request().method() === 'POST');
  await save(dialog);
  const room = await (await created).json();
  async function book(checkIn: string, checkOut: string) {
    const result = await request.post(`${apiBase}/front-desk/walk-in`, {
      headers: admin, data: { roomId: room.id, checkIn, checkOut, guests: 2, customerId, receiveNow: false },
    });
    expect(result.status()).toBe(201);
    return result.json();
  }
  const today = hotelDay();
  const booking = await book(today, addDays(today, 2));
  expect(booking.nightlyPrice).toBe('510000.00');
  expect((await request.patch(`${apiBase}/bookings/${booking.id}/confirm`, { headers: admin })).status()).toBe(200);
  expect((await request.patch(`${apiBase}/bookings/${booking.id}/check-in`, { headers: admin })).status()).toBe(200);

  await page.getByRole('button', { name: `Sửa giá ${typeName}` }).click();
  await dialog.getByLabel('Giá mỗi đêm (VND)').fill('540000');
  await save(dialog);
  await expect(roomTypeCard).toContainText('540.000');
  const future = await book(addDays(today, 7), addDays(today, 8));
  expect(future.nightlyPrice).toBe('540000.00');
  expect(await (await request.get(`${apiBase}/bookings/${booking.id}`, { headers: admin })).json()).toMatchObject({ nightlyPrice: '510000.00' });

  config({ path: new URL('../../.env', import.meta.url), quiet: true });
  const dbUrl = new URL(process.env.TEST_DATABASE_URL ?? '');
  const { databaseName } = fixtures();
  if (!['localhost', '127.0.0.1', '[::1]'].includes(dbUrl.hostname) || dbUrl.pathname !== '/hotel_test' ||
    !/^hotel_e2e_[a-f0-9]{32}$/.test(databaseName)) throw new Error('Expected an isolated E2E database');
  dbUrl.pathname = '/' + databaseName;
  const db = new pg.Client({ connectionString: dbUrl.toString() });
  const service = { id: randomUUID(), name: `Cà phê Admin ${suffix}` };
  await db.connect();
  try {
    await db.query('INSERT INTO hotel.services(id,name,current_price) VALUES($1,$2,45000)', [service.id, service.name]);
    async function orderService() {
      const order = await request.post(`${apiBase}/service-orders`, {
        headers: guest, data: { bookingId: booking.id, items: [{ serviceId: service.id, quantity: 1 }] },
      });
      expect(order.status()).toBe(201);
      return order.json();
    }
    const existingOrder = await orderService();
    await page.getByRole('link', { name: 'Giá món và dịch vụ' }).click();
    await page.getByRole('searchbox', { name: 'Tìm món hoặc dịch vụ' }).fill(`ca phe admin ${suffix}`);
    const card = page.getByRole('article', { name: service.name, exact: true });
    await expect(card).toContainText('45.000');
    const status = page.getByRole('combobox', { name: 'Trạng thái' });
    await status.selectOption('inactive');
    await expect(page.getByRole('heading', { name: 'Không tìm thấy món hoặc dịch vụ' })).toBeVisible();
    await status.selectOption('active');
    await card.getByRole('button', { name: `Sửa giá ${service.name}`, exact: true }).click();
    await dialog.getByLabel('Đơn giá (VND)').fill('55000');
    await save(dialog);
    await expect(card).toContainText('55.000');
    expect((await orderService()).totalAmount).toBe('55000.00');
    expect(await (await request.get(`${apiBase}/service-orders/${existingOrder.id}`, { headers: admin })).json())
      .toMatchObject({ totalAmount: '45000.00' });
  } finally {
    try { await db.query('UPDATE hotel.services SET is_active=false WHERE id=$1', [service.id]); }
    finally { await db.end(); }
  }
  await assertFits(page);
});

test('admin creates staff, changes role, and locks and unlocks access', async ({ page, request }) => {
  const staffName = `Test Staff ${randomUUID().slice(0, 8)}`;
  const email = `${randomUUID()}@frontend-test.invalid`;
  const password = fixtures().password;
  const admin = await authHeaders(request, 'admin');
  const reception = await authHeaders(request, 'reception');
  expect((await request.get(`${apiBase}/admin/users`)).status()).toBe(401);
  expect((await request.get(`${apiBase}/admin/users`, { headers: reception })).status()).toBe(403);
  expect((await request.post(`${apiBase}/admin/rooms`, { headers: reception, data: {} })).status()).toBe(403);
  expect((await request.patch(`${apiBase}/admin/users/${fixtures().users.admin.id.toUpperCase()}`, { headers: admin, data: { status: 'DISABLED' } })).status()).toBe(409);
  const housekeeping = await request.patch(`${apiBase}/admin/users/${fixtures().users.housekeeping.id}`, { headers: admin, data: { status: 'DISABLED' } });
  expect(housekeeping.status()).toBe(409);
  expect((await housekeeping.json()).code).toBe('ADMIN_OPEN_HOUSEKEEPING_TASKS');
  await login(page, 'admin');
  await page.getByRole('link', { name: 'Tài khoản', exact: true }).click();
  await page.getByRole('button', { name: 'Tạo tài khoản nhân viên' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Họ và tên').fill(staffName);
  await dialog.getByLabel('Email').fill(email.toUpperCase());
  await dialog.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await save(dialog);
  const signIn = () => request.post(`${apiBase}/auth/login`, { data: { email, password } });
  const signedIn = await signIn();
  expect(signedIn.status()).toBe(200);
  const token = await signedIn.json();
  const headers = { Authorization: `Bearer ${token.accessToken}` };
  const me = () => request.get(`${apiBase}/auth/me`, { headers });
  expect(await (await me()).json()).toMatchObject({ email, role: 'RECEPTIONIST' });

  await page.getByRole('searchbox').fill(email);
  await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
  const accountCard = page.getByRole('article', { name: staffName, exact: true });
  await expect(accountCard).toContainText(email);
  const edit = accountCard.getByRole('button', { name: `Sửa quyền truy cập của ${staffName}` });
  await edit.click();
  await dialog.getByLabel('Vai trò').selectOption('HOUSEKEEPING');
  await save(dialog);
  expect(await (await me()).json()).toMatchObject({ role: 'HOUSEKEEPING' });
  await edit.click();
  await dialog.getByLabel('Trạng thái').selectOption('DISABLED');
  await save(dialog);
  await expect(accountCard).toContainText('Đã khóa');
  expect((await me()).status()).toBe(401);
  expect((await signIn()).status()).toBe(401);
  await edit.click();
  await dialog.getByLabel('Trạng thái').selectOption('ACTIVE');
  await save(dialog);
  await expect(accountCard).toContainText('Hoạt động');
  expect((await signIn()).status()).toBe(200);
  await assertFits(page);
});
