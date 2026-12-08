import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, Pencil, Phone, Plus, Search } from 'lucide-react';
import { Button, Dialog, EmptyState, ErrorState, FormField, Input, LinkButton, LoadingState, PageHeading, Pagination, PasswordInput } from '../components/ui';
import { useToast } from '../components/toast-context';
import { useAuth } from '../features/auth/auth-context';
import { roleLabel, roles, type Role, type User } from '../features/auth/contracts';
import type { Page, RoomType, Service } from '../features/guest/contracts';
import { displayLocale, errorToken, safeError, t as tr, useLocale } from '../i18n';
import { catalogName } from '../i18n/catalog';
import { formatMoney } from '../i18n/format';
import { api } from '../lib/api';
import './admin-cards.css';

const staffRoles = roles.filter(role => role !== 'GUEST');
const maxPrice = 999999999999;
const maxInt = 2147483647;

function useAdminQuery<T>(path: string) {
  return useQuery({
    queryKey: ['administration', path],
    queryFn: ({ signal }) => api.request<T>(`/admin${path}`, { signal }),
  });
}

function AdminEditor({ title, path, method, onClose, body, children }: {
  title: string;
  path: string;
  method: 'POST' | 'PATCH';
  onClose: () => void;
  body: (form: FormData) => object | null;
  children: ReactNode;
}) {
  const client = useQueryClient();
  const toast = useToast();
  const mutation = useMutation({
    gcTime: 0,
    mutationFn: (data: object) => api.request(`/admin${path}`, { method, body: data }),
    onSuccess: () => {
      void Promise.all(['administration', 'guest', 'reception', 'housekeeping'].map(key =>
        client.invalidateQueries({ queryKey: [key] }),
      ));
      toast(() => tr("admin:management.saved"));
      onClose();
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mutation.isPending) return;
    const data = body(new FormData(event.currentTarget));
    if (data) mutation.mutate(data);
    else onClose();
  }

  return (
    <Dialog open title={title} onClose={() => { if (!mutation.isPending) onClose(); }}>
      <form onSubmit={submit} className="space-y-4">
        <fieldset disabled={mutation.isPending} className="grid gap-3 sm:grid-cols-2">{children}</fieldset>
        {mutation.isError && <p role="alert" className="form-error">{safeError(mutation.error)}</p>}
        <div className="dialog-actions">
          <Button type="button" variant="secondary" disabled={mutation.isPending} onClick={onClose}>{tr("admin:management.cancel")}</Button>
          <Button type="submit" busy={mutation.isPending}>{tr("admin:management.save")}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function PriceField({ current, label }: { current?: string; label: string }) {
  return (
    <FormField name="admin-price" label={label} hint={current === undefined ? undefined : tr("admin:management.currentPrice", { price: formatMoney(current) })}>
      <Input
        name="price" id="admin-price" type="number" min={1} max={maxPrice} step={1} required
        defaultValue={current && Number.isInteger(Number(current)) && Number(current) > 0 ? Number(current) : undefined}
        aria-describedby={current === undefined ? undefined : 'admin-price-hint'}
      />
    </FormField>
  );
}

function PriceEditor({ title, label, path, current, onClose }: {
  title: string; label: string; path: string; current: string; onClose: () => void;
}) {
  return (
    <AdminEditor title={title} path={path} method="PATCH" onClose={onClose}
      body={form => ({ price: Number(form.get('price')) })}>
      <PriceField label={label} current={current} />
    </AdminEditor>
  );
}

function AdminCard({ title, id, children, footer }: { title: string; id: string; children: ReactNode; footer: ReactNode }) {
  const heading = `admin-card-${id}`;
  return (
    <article className="admin-card" aria-labelledby={heading}>
      <div className="admin-card-body">
        <h2 id={heading}>{title}</h2>
        {children}
      </div>
      <div className="admin-card-footer">{footer}</div>
    </article>
  );
}

export function AdminRoomsPage() {
  useLocale();
  const roomTypes = useAdminQuery<RoomType[]>('/room-types');
  const [editor, setEditor] = useState<'room' | 'type' | RoomType | null>(null);
  const close = () => setEditor(null);
  const title = tr("admin:management.rooms");

  return (
    <section className="mx-auto w-full max-w-6xl space-y-5">
      <PageHeading title={title} description={tr("admin:management.roomsDescription")} action={
        <div className="admin-card-actions">
          <Button type="button" onClick={() => setEditor('room')} disabled={!roomTypes.data?.length}><Plus size={16} />{tr("admin:management.addRoom")}</Button>
          <Button type="button" variant="secondary" onClick={() => setEditor('type')}><Plus size={16} />{tr("admin:management.addRoomType")}</Button>
          <LinkButton to="/admin/rooms" variant="secondary">{tr("admin:management.roomBoard")}</LinkButton>
        </div>
      } />
      {roomTypes.isPending && <LoadingState />}
      {roomTypes.isError && <ErrorState message={errorToken(roomTypes.error)} retry={() => void roomTypes.refetch()} />}
      {roomTypes.data && (
        roomTypes.data.length ? (
          <div className="admin-card-grid">
            {roomTypes.data.map(type => {
              const name = catalogName(type.name);
              return (
                <AdminCard key={type.id} id={type.id} title={name} footer={
                  <>
                    <div className="admin-card-price">
                      <small>{tr("admin:management.nightRateLabel")}</small>
                      <strong>{formatMoney(type.nightlyPrice)}</strong>
                    </div>
                    <Button type="button" variant="secondary" onClick={() => setEditor(type)}
                      aria-label={tr("admin:management.editPriceFor", { name })}>
                      <Pencil size={14} aria-hidden="true" />{tr("admin:management.editPrice")}
                    </Button>
                  </>
                }>
                  <dl className="admin-card-facts">
                    <div><dt>{tr("admin:management.guests")}</dt><dd>{type.maxGuests}</dd></div>
                    <div><dt>{tr("admin:management.beds")}</dt><dd>{type.bedCount ?? '—'}</dd></div>
                  </dl>
                </AdminCard>
              );
            })}
          </div>
        ) : (
          <EmptyState title={tr("admin:management.noRoomTypes")} description={tr("admin:management.noRoomTypesHelp")} />
        )
      )}
      {editor === 'room' && (
        <AdminEditor title={tr("admin:management.addRoom")} path="/rooms" method="POST" onClose={close} body={form => ({
          roomNumber: form.get('roomNumber'), roomTypeId: form.get('roomTypeId'), floor: Number(form.get('floor')),
          operationalStatus: form.get('operationalStatus'),
        })}>
          <FormField name="admin-room-number" label={tr("admin:management.roomNumber")}>
            <Input name="roomNumber" id="admin-room-number" required maxLength={12} />
          </FormField>
          <FormField name="admin-room-floor" label={tr("admin:management.floor")}>
            <Input name="floor" id="admin-room-floor" type="number" required step={1} min={-maxInt - 1} max={maxInt} />
          </FormField>
          <FormField name="admin-room-type" label={tr("admin:management.roomType")}>
            <select className="input" name="roomTypeId" id="admin-room-type" required defaultValue="">
              <option value="" disabled>{tr("admin:management.selectRoomType")}</option>
              {roomTypes.data?.map(type => <option key={type.id} value={type.id}>{catalogName(type.name)}</option>)}
            </select>
          </FormField>
          <FormField name="admin-room-status" label={tr("admin:management.status")}>
            <select className="input" name="operationalStatus" id="admin-room-status">
              <option value="ACTIVE">{tr("admin:management.roomActive")}</option>
              <option value="OUT_OF_SERVICE">{tr("admin:management.roomOutOfService")}</option>
            </select>
          </FormField>
        </AdminEditor>
      )}
      {editor === 'type' && (
        <AdminEditor title={tr("admin:management.addRoomType")} path="/room-types" method="POST" onClose={close} body={form => ({
          name: form.get('name'), description: form.get('description'), maxGuests: Number(form.get('maxGuests')),
          bedCount: Number(form.get('bedCount')), price: Number(form.get('price')),
        })}>
          <FormField name="admin-type-name" label={tr("admin:management.roomType")}>
            <Input name="name" id="admin-type-name" required maxLength={80} />
          </FormField>
          <PriceField label={tr("admin:management.nightRate")} />
          <FormField name="admin-guests" label={tr("admin:management.guests")}>
            <Input name="maxGuests" id="admin-guests" type="number" required min={1} max={maxInt} step={1} />
          </FormField>
          <FormField name="admin-beds" label={tr("admin:management.beds")}>
            <Input name="bedCount" id="admin-beds" type="number" required min={1} max={maxInt} step={1} />
          </FormField>
          <div className="sm:col-span-2">
            <FormField name="admin-description" label={tr("admin:management.description")}>
              <textarea className="input" name="description" id="admin-description" maxLength={2000} rows={3} />
            </FormField>
          </div>
        </AdminEditor>
      )}
      {editor && typeof editor === 'object' && (
        <PriceEditor title={tr("admin:management.editPriceFor", { name: catalogName(editor.name) })}
          path={`/room-types/${editor.id}/price`} label={tr("admin:management.nightRate")} current={editor.nightlyPrice} onClose={close} />
      )}
    </section>
  );
}

function serviceSearchText(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
}

export function AdminServicesPage() {
  useLocale();
  const services = useAdminQuery<Service[]>('/services');
  const [selected, setSelected] = useState<Service | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const title = tr("admin:management.servicePrices");
  const searchText = serviceSearchText(search);
  const visibleServices = (services.data ?? []).filter(service =>
    (status === 'all' || service.isActive === (status === 'active')) &&
    (serviceSearchText(service.name).includes(searchText) || serviceSearchText(catalogName(service.name)).includes(searchText)),
  );

  return (
    <section className="mx-auto w-full max-w-6xl">
      <PageHeading title={title} description={tr("admin:management.servicesDescription")} />
      {services.isPending && <LoadingState />}
      {services.isError && <ErrorState message={errorToken(services.error)} retry={() => void services.refetch()} />}
      {services.data && (
        <>
          <div className="admin-card-toolbar">
            <div className="admin-card-search" role="search">
              <Search size={17} aria-hidden="true" />
              <Input type="search" value={search} onChange={event => setSearch(event.target.value)}
                aria-label={tr("admin:management.searchServices")} placeholder={tr("admin:management.searchServices")} />
            </div>
            <select className="input admin-service-status" value={status} onChange={event => setStatus(event.target.value)}
              aria-label={tr("admin:management.status")}>
              <option value="all">{tr("admin:management.allServiceStatuses")}</option>
              <option value="active">{tr("admin:management.available")}</option>
              <option value="inactive">{tr("admin:management.unavailable")}</option>
            </select>
            <p className="admin-service-count" role="status">
              {tr("admin:management.serviceResults", { shown: visibleServices.length.toLocaleString(displayLocale()), total: services.data.length.toLocaleString(displayLocale()) })}
            </p>
          </div>
          {visibleServices.length > 0 ? (
            <div className="admin-card-grid">
              {visibleServices.map(service => {
                const name = catalogName(service.name);
                return (
                  <AdminCard key={service.id} id={service.id} title={name} footer={
                    <>
                      <div className="admin-card-price"><strong>{formatMoney(service.currentPrice)}</strong></div>
                      <Button type="button" variant="secondary" onClick={() => setSelected(service)}
                        aria-label={tr("admin:management.editPriceFor", { name })}>
                        <Pencil size={14} aria-hidden="true" />{tr("admin:management.editPrice")}
                      </Button>
                    </>
                  }>
                    <span className={`admin-card-status${service.isActive ? ' is-active' : ''}`}>
                      {service.isActive ? tr("admin:management.available") : tr("admin:management.unavailable")}
                    </span>
                  </AdminCard>
                );
              })}
            </div>
          ) : (
            <EmptyState title={tr("admin:management.noServiceResults")} description={tr("admin:management.noServiceResultsHelp")} />
          )}
        </>
      )}
      {selected && (
        <PriceEditor title={tr("admin:management.editPriceFor", { name: catalogName(selected.name) })}
          path={`/services/${selected.id}/price`} label={tr("admin:management.price")} current={selected.currentPrice} onClose={() => setSelected(null)} />
      )}
    </section>
  );
}

function RoleField({ role }: { role: Role }) {
  return (
    <FormField name="admin-role" label={tr("admin:management.role")}>
      <select className="input" id="admin-role" name="role" defaultValue={role}>
        {staffRoles.map(option => <option key={option} value={option}>{roleLabel[option]}</option>)}
      </select>
    </FormField>
  );
}

export function AdminAccountsPage() {
  useLocale();
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [editor, setEditor] = useState<'new' | User | null>(null);
  const accounts = useAdminQuery<Page<User>>(`/users?${new URLSearchParams({ page: String(page), q: search })}`);
  const close = () => setEditor(null);
  const title = tr("admin:management.accounts");

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(String(new FormData(event.currentTarget).get('search')).trim());
    setPage(1);
  }

  return (
    <section className="mx-auto w-full max-w-6xl space-y-5">
      <PageHeading title={title} action={
        <Button type="button" onClick={() => setEditor('new')}><Plus size={16} />{tr("admin:management.addStaff")}</Button>
      } />
      <form role="search" className="admin-card-toolbar" onSubmit={submitSearch}>
        <div className="admin-card-search">
          <Search size={17} aria-hidden="true" />
          <Input name="search" type="search" maxLength={120} aria-label={tr("admin:management.searchAccounts")}
            placeholder={tr("admin:management.searchAccounts")} />
        </div>
        <Button type="submit" variant="secondary">{tr("admin:management.search")}</Button>
      </form>
      {accounts.isPending && <LoadingState />}
      {accounts.isError && <ErrorState message={errorToken(accounts.error)} retry={() => void accounts.refetch()} />}
      {accounts.data && (
        <>
          {accounts.data.data.length ? (
            <div className="admin-card-grid">
              {accounts.data.data.map(account => (
                <AdminCard key={account.id} id={account.id} title={account.fullName} footer={
                  account.id === user?.id
                    ? <span className="admin-card-self">{tr("admin:management.yourAccount")}</span>
                    : <Button type="button" variant="secondary" onClick={() => setEditor(account)}
                      aria-label={tr("admin:management.editAccountFor", { name: account.fullName })}>
                      <Pencil size={14} aria-hidden="true" />{tr("admin:management.editAccess")}
                    </Button>
                }>
                  <div className="admin-card-account-meta">
                    <span className="admin-card-role">{roleLabel[account.role]}</span>
                    <span className={`admin-card-status${account.status === 'ACTIVE' ? ' is-active' : ''}`}>
                      {account.status === 'ACTIVE' ? tr("admin:management.accountActive") : tr("admin:management.accountDisabled")}
                    </span>
                  </div>
                  {(account.email || account.phone) && (
                    <dl className="admin-card-contacts">
                      {account.email && <div><dt><Mail size={14} aria-hidden="true" /><span className="sr-only">{tr("admin:management.email")}</span></dt><dd>{account.email}</dd></div>}
                      {account.phone && <div><dt><Phone size={14} aria-hidden="true" /><span className="sr-only">{tr("admin:management.phone")}</span></dt><dd>{account.phone}</dd></div>}
                    </dl>
                  )}
                </AdminCard>
              ))}
            </div>
          ) : (
            <EmptyState title={tr("admin:management.noAccounts")} description={tr("admin:management.noAccountsHelp")} />
          )}
          {accounts.data.meta.totalPages > 1 && (
            <Pagination page={page} pageSize={accounts.data.meta.pageSize} total={accounts.data.meta.total} onChange={setPage} />
          )}
        </>
      )}
      {editor === 'new' && (
        <AdminEditor title={tr("admin:management.addStaff")} path="/users" method="POST" onClose={close} body={form => ({
          fullName: form.get('fullName'), email: form.get('email'), phone: form.get('phone') || undefined,
          password: form.get('password'), role: form.get('role'),
        })}>
          <FormField name="admin-staff-name" label={tr("admin:management.fullName")}>
            <Input name="fullName" id="admin-staff-name" required maxLength={120} />
          </FormField>
          <FormField name="admin-staff-email" label={tr("admin:management.email")}>
            <Input name="email" id="admin-staff-email" type="email" required maxLength={254} />
          </FormField>
          <FormField name="admin-staff-phone" label={tr("admin:management.optionalPhone")}>
            <Input name="phone" id="admin-staff-phone" type="tel" maxLength={24} />
          </FormField>
          <FormField name="admin-staff-password" label={tr("admin:management.password")} hint={tr("admin:management.passwordHint")}>
            <PasswordInput name="password" id="admin-staff-password" autoComplete="new-password" required
              minLength={8} maxLength={256} aria-describedby="admin-staff-password-hint" />
          </FormField>
          <RoleField role="RECEPTIONIST" />
        </AdminEditor>
      )}
      {editor && typeof editor === 'object' && (
        <AdminEditor title={tr("admin:management.editAccountFor", { name: editor.fullName })} path={`/users/${editor.id}`}
          method="PATCH" onClose={close} body={form => {
            const status = form.get('status') ?? undefined;
            const role = form.get('role') ?? undefined;
            const change = { status: status === editor.status ? undefined : status, role: role === editor.role ? undefined : role };
            return change.status || change.role ? change : null;
          }}>
          {editor.role !== 'GUEST' && editor.email && <RoleField role={editor.role} />}
          <FormField name="admin-account-status" label={tr("admin:management.status")}>
            <select className="input" name="status" id="admin-account-status" defaultValue={editor.status}>
              <option value="ACTIVE">{tr("admin:management.accountActive")}</option>
              <option value="DISABLED">{tr("admin:management.accountDisabled")}</option>
            </select>
          </FormField>
        </AdminEditor>
      )}
    </section>
  );
}
