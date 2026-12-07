import { catalogName } from "../../i18n/catalog";
import { displayLocale, safeError, t as tr, useLocale } from "../../i18n";


import { Trans } from "react-i18next";
import { DeskLink, DeskLinkButton } from "./navigation";
import { StayHistory } from './stay-history';
import { ExtendStayDialog } from './extend-stay-dialog';
import { awaitingOnlinePayment, deskBookingStatusLabel } from './contracts';
import { useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useOutletContext, useSearchParams } from "react-router";
import {
  Bell,
  BellRing,
  BedDouble,
  Broom,
  Calendar,
  ChevronRight,
  FileText,
  LogIn,
  Phone,
  Plus,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  Wrench,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../../components/kamra-ui";
import { Button, Dialog, ErrorState } from "../../components/ui";
import { GuestBadge, Skeleton } from "../guest/components";
import { money, type Page } from "../guest/contracts";
import type { Dashboard, DeskRoom, DeskBooking } from "./contracts";
import { useDeskBase, useDeskGet, useRefreshDesk } from "./queries";

import {
  formatStayDateDisplay,
  hotelToday,
  roomState,
  shiftDate,
} from "./room-state";
import { CreateServiceOrder } from "./create-service-order";
import { UnifiedBookingModal } from "./unified-booking-modal";

import { RoomRequestsDrawer, useRoomRequests } from "./room-requests";
import { RoomConditionEditor } from './room-condition-editor';
import type { BoardRoom } from '../housekeeping/contracts';
import { useHousekeepingGet } from '../housekeeping/queries';

export function ReceptionDashboard() {
  useLocale();
  const receptionHeader = useOutletContext<HTMLDivElement | null>();
  const base = useDeskBase(),
    refresh = useRefreshDesk();
  const [params, setParams] = useSearchParams();

  const requests = useRoomRequests();
  const [extensionBooking, setExtensionBooking] = useState<DeskBooking | null>(null);
  const [serviceBooking, setServiceBooking] = useState<DeskBooking | null>(null);
  const [requestRoom, setRequestRoom] = useState<string | null>(null);
  const [requestsOnly, setRequestsOnly] = useState(false);
  const pendingOrders = requests.data ?? [];
  const requestRooms = new Set(pendingOrders.map(order => order.roomNumber));

  const floorParam = params.get("floor");
  const bedsParam = params.get("beds");
  const stateParam = params.get("state");
  const modeParam = params.get("mode");
  const urlRoomId = params.get("roomId");
  const isBookingMode = modeParam === "booking";

  const floor = floorParam || "All";
  const setFloor = (newFloor: string) => {
    const next = new URLSearchParams(params);
    if (newFloor === "All") next.delete("floor");
    else next.set("floor", newFloor);
    setParams(next);
  };

  const [manualSelectedRoom, setManualSelectedRoom] = useState<DeskRoom | null | undefined>(undefined);
  const [manualBookingRoom, setManualBookingRoom] = useState<DeskRoom | null | undefined>(undefined);
  const [nightSelection, setNightSelection] = useState<{ roomId: string; dates: string[] } | null>(null);
  const [bookingDates, setBookingDates] = useState<{ checkIn: string; checkOut: string } | null>(null);

  const query = useDeskGet<Dashboard>("/front-desk/dashboard");
  const todayStr = query.data?.today ?? hotelToday();
  const overdue = useDeskGet<Page<DeskBooking>>(`/front-desk/bookings?view=overdue&date=${todayStr}&pageSize=5`);

  // Facets for complete floor list
  const facets = useDeskGet<{
    types: { id: string; name: string }[];
    floors: number[];
  }>("/front-desk/room-filters");

  // Get room list for Room Board, filtered by floor on the server if selected
  const roomsPath =
    floor === "All"
      ? `/front-desk/rooms?pageSize=100&start=${todayStr}&end=${shiftDate(todayStr, 7)}`
      : `/front-desk/rooms?pageSize=100&floor=${floor}&start=${todayStr}&end=${shiftDate(todayStr, 7)}`;
  const roomsQuery = useDeskGet<Page<DeskRoom>>(roomsPath);

  const d = query.data;
  const allRooms = roomsQuery.data?.data || [];
  const urlRoom = allRooms.find((r) => r.id === urlRoomId);
  const urlOpensBooking = isBookingMode && !!urlRoom && roomState(urlRoom, todayStr) === 'ready';

  // Selected room for action drawer
  const selectedRoom =
    manualSelectedRoom !== undefined
      ? allRooms.find((r) => r.id === manualSelectedRoom?.id) ?? manualSelectedRoom
      : urlRoomId && !urlOpensBooking
      ? allRooms.find((r) => r.id === urlRoomId) ?? null
      : null;

  // Selected room for UnifiedBookingModal
  const bookingRoom =
    manualBookingRoom !== undefined
      ? manualBookingRoom
      : urlRoomId && urlOpensBooking
      ? allRooms.find((r) => r.id === urlRoomId) ?? null
      : null;

  const setSelectedRoom = (r: DeskRoom | null) => {
    setNightSelection(null);
    setManualSelectedRoom(r);
  };
  const setBookingRoom = (r: DeskRoom | null) => {
    setBookingDates(null);
    setManualBookingRoom(r);
  };
  const roomWork = useHousekeepingGet<Page<BoardRoom>>(
    `/housekeeping/board?roomId=${selectedRoom?.id ?? ''}&pageSize=1`,
    !!selectedRoom,
  );
  const openTask = roomWork.data?.data[0]?.openTask;
  const housekeepingTarget = openTask
    ? `${base}/housekeeping/tasks/${openTask.id}`
    : `${base}/housekeeping?roomId=${selectedRoom?.id ?? ''}`;
  const openRoomWork = (event: MouseEvent<HTMLAnchorElement>) => {
    if (roomWork.isPending || roomWork.isError) {
      event.preventDefault();
      if (roomWork.isError) void roomWork.refetch();
      return;
    }
    setSelectedRoom(null);
  };

  // Determine floors available from facets or loaded rooms
  const floorList =
    facets.data?.floors && facets.data.floors.length > 0
      ? [...facets.data.floors].sort((a, b) => Number(a) - Number(b))
      : Array.from(new Set(allRooms.map((r) => r.floor || 1))).sort(
          (a, b) => Number(a) - Number(b),
        );

  const shownRooms = allRooms.filter((r) => {
    if ((bedsParam === '1' || bedsParam === '2') && r.roomType.bedCount !== Number(bedsParam)) return false;
    if (requestsOnly && !requestRooms.has(r.roomNumber)) return false;
    if (floor !== "All" && String(r.floor) !== floor) return false;
    if (stateParam === "ready") {
      if (roomState(r) !== "ready") return false;
    } else if (stateParam === "occupied") {
      if (!r.bookings.some((b) => b.status === "CHECKED_IN")) return false;
    } else if (stateParam === "dirty") {
      if (
        r.housekeepingStatus !== "DIRTY" &&
        r.housekeepingStatus !== "CLEANING"
      ) {
        return false;
      }
    }
    return true;
  });

  // Group shown rooms by floor for display
  const shownFloors =
    floor === "All" ? floorList : [Number(floor)];

  const handleRoomClick = (room: DeskRoom) => {
    if (isBookingMode && roomState(room, todayStr) === 'ready') {
      setSelectedRoom(null);
      setBookingRoom(room);
    } else {
      setBookingRoom(null);
      setSelectedRoom(room);
    }
  };

  const overviewHeader = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <h1 className="text-base font-semibold text-zinc-900 tracking-tight sm:text-lg">{tr("reception:today.receptionOverview")}</h1>
      <button
        type="button"
        onClick={() => void refresh()}
        disabled={query.isFetching}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 shadow-2xs transition-colors cursor-pointer"
      >
        <RefreshCw
          className={`size-3.5 text-zinc-500 ${query.isFetching ? "animate-spin" : ""}`}
        />
        <span>{tr("reception:today.refresh")}</span>
      </button>
    </div>
  );

  return (
    <div className="space-y-3">
      {receptionHeader ? createPortal(overviewHeader, receptionHeader) : overviewHeader}
      {query.isPending ? (
        <Skeleton />
      ) : query.error ? (
        <ErrorState
          message={safeError(query.error)}
          retry={() => void query.refetch()}
        />
      ) : (
        d && (
          <>
            {/* Quick Alert Bar for pending operations */}
            {((overdue.data?.meta.total ?? 0) > 0 || d.counts.pending > 0 || d.counts.orders > 0) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
                <span className="font-semibold uppercase tracking-wider">{tr("reception:today.attentionNeeded")}</span>
                {(overdue.data?.meta.total ?? 0) > 0 && (
                  <DeskLink to={`${base}/bookings?view=overdue`} className="font-medium hover:underline text-amber-800">{tr("reception:today.valueOverdueArrivalsAwaitingAction", { value0: (overdue.data!.meta.total) })}</DeskLink>
                )}
                {d.counts.pending > 0 && (
                  <DeskLink
                    to={`${base}/bookings?status=PENDING`}
                    className="inline-flex items-center gap-1 font-medium hover:underline text-amber-800"
                  >
                    <span>{tr("reception:today.valueReservationsAwaitingPaymentConfirmation", { value0: (d.counts.pending) })}</span>
                    <ChevronRight className="size-3" />
                  </DeskLink>
                )}
                {d.counts.orders > 0 && (
                  <DeskLink
                    to={`${base}/service-orders?status=PENDING`}
                    className="inline-flex items-center gap-1 font-medium hover:underline text-amber-800"
                  >
                    <span>{tr("reception:today.valueRoomServiceOrdersPending", { value0: (d.counts.orders) })}</span>
                    <ChevronRight className="size-3" />
                  </DeskLink>
                )}
              </div>
            )}

            {/* Unified Room Board Card - Full Width */}
            <Card className="w-full">
                  <CardHeader>
                    <div>
                      <CardTitle>{tr("reception:today.roomStatusBoard")}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {/* Booking Mode Banner */}
                    {isBookingMode && (
                      <div className="mb-3 flex items-center justify-between rounded-lg border border-brand-200 bg-brand-50/80 px-3 py-2 text-xs text-brand-900">
                        <div className="flex items-center gap-2">
                          <Plus className="size-4 text-brand-600 shrink-0" />
                          <span><Trans ns="reception" i18nKey="today.newReservationModeChooseASuitableRoomOnTheBoardBelowTo" components={{ part0: <strong /> }} /></span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next = new URLSearchParams(params);
                            next.delete("mode");
                            setParams(next);
                          }}
                          className="text-xs font-semibold text-brand-700 hover:underline cursor-pointer"
                        >{tr("reception:today.exitMode")}</button>
                      </div>
                    )}

                    {/* Floor Tabs & Filters */}
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-2">
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() => setFloor("All")}
                          className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                            floor === "All"
                              ? "bg-brand-50 text-brand-700 font-semibold"
                              : "text-zinc-500 hover:text-zinc-800"
                          }`}
                        >{tr("reception:today.allFloors")}</button>
                        {floorList.map((fl) => (
                          <button
                            key={fl}
                            type="button"
                            onClick={() => setFloor(String(fl))}
                            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                              floor === String(fl)
                                ? "bg-brand-50 text-brand-700 font-semibold"
                                : "text-zinc-500 hover:text-zinc-800"
                            }`}
                          >{tr("reception:today.floorValue", { value0: (fl) })}</button>
                        ))}
                      </div>

                      <div role="group" aria-label={tr("reception:today.filterByBedCount")} className="flex items-center gap-1 border-l border-zinc-200 pl-3">
                        {[1, 2].map((beds) => (
                          <button key={beds} type="button" aria-pressed={bedsParam === String(beds)}
                            onClick={() => {
                              const next = new URLSearchParams(params);
                              if (bedsParam === String(beds)) next.delete('beds');
                              else next.set('beds', String(beds));
                              setParams(next);
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${bedsParam === String(beds) ? 'bg-brand-50 text-brand-700 font-semibold' : 'text-zinc-500 hover:text-zinc-800'}`}>
                            <BedDouble className="size-3.5" />{tr("common:supplement.bedCount", { value0: beds })}</button>
                        ))}
                      </div>
                      <div className="flex items-center gap-3">
                      {requestsOnly && <DeskLink to={`${base}/service-orders`} className="text-xs text-emerald-800 underline underline-offset-2">{tr("reception:roomRequests.allServiceOrders")}</DeskLink>}
                      <button type="button" aria-pressed={requestsOnly} disabled={!requests.data} onClick={() => setRequestsOnly(!requestsOnly)} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${requestsOnly ? "border-amber-400 bg-amber-100 text-amber-900" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
                        <BellRing className="size-3.5" /> {tr("common:supplement.requestsTitle", { value0: requests.data ? requestRooms.size : '…' })}
                      </button>
                      </div>
                      {stateParam && (
                        <div className="flex items-center gap-1.5 text-xs text-zinc-600 bg-zinc-100 px-2 py-0.5 rounded-md">
                          <span><Trans ns="reception" i18nKey="today.filterValue" values={{ value0: (stateParam === "ready"
                                ? tr("common:supplement.cleanVacant")
                                : stateParam === "occupied"
                                ? tr("common:supplement.occupied")
                                : tr("common:supplement.needsCleaning")) }} components={{ part0: <strong /> }} /></span>
                          <button
                            type="button"
                            onClick={() => {
                              const next = new URLSearchParams(params);
                              next.delete("state");
                              setParams(next);
                            }}
                            className="font-bold text-zinc-400 hover:text-zinc-800 ml-1 cursor-pointer"
                            title={tr("reception:today.clearFilters")}
                          >{tr("reception:today.label")}</button>
                        </div>
                      )}
                    </div>

                    {requests.error && <div role="alert" className="mb-3 text-xs text-rose-700">{tr("reception:today.unableToLoadRequestNotifications")}<button type="button" className="underline" onClick={() => void requests.refetch()}>{tr("reception:today.tryAgain")}</button></div>}
                    {/* Room Grid by Floor */}
                    {roomsQuery.isPending ? (
                      <div className="py-8">
                        <Skeleton />
                      </div>
                    ) : roomsQuery.error ? (
                      <div className="py-6">
                        <ErrorState
                          message={safeError(roomsQuery.error)}
                          retry={() => void roomsQuery.refetch()}
                        />
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {shownRooms.length === 0 && <p className="py-6 text-center text-sm text-zinc-500">{tr("reception:today.noRoomsMatchTheFilters")}</p>}
                        {shownFloors.map((fl) => {
                        const roomsOnFloor = shownRooms.filter(
                          (r) => Number(r.floor || 1) === fl,
                        );
                        if (!roomsOnFloor.length) return null;
                        return (
                          <div key={fl} className="flex items-start gap-2.5 sm:gap-3">
                            <div className="w-11 sm:w-13 shrink-0 pt-2 text-xs font-semibold text-zinc-400">{tr("reception:today.floorValue", { value0: (fl) })}</div>
                            <div className="grid flex-1 grid-cols-[repeat(auto-fill,minmax(110px,165px))] gap-2 sm:gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(130px,175px))]">
                              {roomsOnFloor.map((room) => {
                                const roomOrders = pendingOrders.filter(order => order.roomNumber === room.roomNumber);
                                const occupiedBooking = room.bookings.find(
                                  (b) => b.status === "CHECKED_IN",
                                );
                                const occupied = Boolean(occupiedBooking);
                                const isDirty = room.housekeepingStatus === "DIRTY";
                                const isCleaning = room.housekeepingStatus === "CLEANING";
                                const isOoo = room.operationalStatus !== "ACTIVE";
                                const reservedBooking = room.bookings.find(b => ['PENDING', 'CONFIRMED'].includes(b.status) && !awaitingOnlinePayment(b) && b.checkIn <= todayStr && b.checkOut > todayStr);
                                const isClean = !occupied && !reservedBooking && !isDirty && !isCleaning && !isOoo;

                                const arrivingBooking =
                                  !occupied &&
                                  (room.bookings.find(
                                    (b) => b.status === "CONFIRMED" && b.checkIn === todayStr,
                                  ) ||
                                    (d?.arrivals || []).find(
                                      (a) => a.roomNumber === room.roomNumber && !awaitingOnlinePayment(a),
                                    ));

                                const isDepartingToday =
                                  occupied && occupiedBooking?.checkOut === todayStr;
                                const isOverdue =
                                  occupied &&
                                  Boolean(
                                    occupiedBooking?.checkOut &&
                                      occupiedBooking.checkOut < todayStr,
                                  );

                                const hasNextBooking = isOverdue && room.bookings.some(b => ["PENDING", "CONFIRMED"].includes(b.status) && b.checkOut > todayStr);

                                const assigneeNames = room.housekeepingAssignees?.join(", ");
                                const awaitingStart = isDirty && room.awaitingHousekeepingStart;
                                const statusToneClass = occupied
                                  ? "border-brand-700 bg-brand-700 text-white shadow-xs"
                                  : isOoo
                                  ? "border-rose-300 bg-rose-50 text-rose-950 hover:bg-rose-100/70"
                                  : awaitingStart
                                  ? "border-violet-300 bg-violet-50 text-violet-950 hover:bg-violet-100/70"
                                  : reservedBooking
                                  ? "border-sky-300 bg-sky-50 text-sky-950"
                                  : isDirty
                                  ? "border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100/70"
                                  : isCleaning
                                  ? "border-sky-300 bg-sky-50 text-sky-950 hover:bg-sky-100/70"
                                  : "border-emerald-300 bg-emerald-50 text-emerald-950 hover:bg-emerald-100/70";

                                const staySubInfo = occupiedBooking
                                  ? [
                                      occupiedBooking.nights && occupiedBooking.nights > 0
                                        ? tr("reception:today.valueNights", { value0: (occupiedBooking.nights) })
                                        : null,
                                      occupiedBooking.guestCount && occupiedBooking.guestCount > 0
                                        ? tr("reception:today.valueGuests", { value0: (occupiedBooking.guestCount) })
                                        : null,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")
                                  : "";

                                return (
                                  <div key={room.id} className="relative flex flex-col">
                                  <button
                                    type="button"
                                    onClick={() => handleRoomClick(room)}
                                    className={`today-room w-full min-h-[132px] flex flex-col justify-between rounded-xl border p-2 sm:p-2.5 text-start transition-all cursor-pointer hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-brand-600 ${statusToneClass} ${
                                      isBookingMode && isClean
                                        ? "ring-2 ring-brand-500 ring-offset-1"
                                        : ""
                                    }`}
                                  >
                                    {/* Top Row: Room Number & Icon / Badges */}
                                    <div>
                                      <div className="flex items-center justify-between gap-1">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <strong className="text-[15px] sm:text-[17px] font-extrabold tracking-tight tabular-nums leading-none truncate">
                                            {room.roomNumber}
                                          </strong>
                                          {isDepartingToday && (
                                            <span
                                              className="rounded bg-amber-400 text-amber-950 px-1.5 py-0.5 text-[9px] font-bold leading-none shrink-0"
                                              title={tr("reception:today.theGuestIsDueToCheckOutToday")}
                                            >{tr("reception:cashier.dueToday")}</span>
                                          )}
                                          {isOverdue && (
                                            <span
                                              className="rounded bg-rose-500 text-white px-1.5 py-0.5 text-[9px] font-bold leading-none shrink-0"
                                              title={hasNextBooking ? tr("reception:today.theStayIsOverdueAndAnotherReservationFollowsArrangeAnExtensionOr") : tr("reception:today.checkOutDateOverdue")}
                                            >
                                              {hasNextBooking ? tr("reception:today.overdue") : tr("reception:today.overdue2")}
                                            </span>
                                          )}
                                          {!occupied && arrivingBooking && (
                                            <span
                                              className="rounded bg-sky-200 text-sky-950 px-1 py-0.5 text-[9px] font-bold leading-none shrink-0"
                                              title={tr("reception:today.aGuestIsDueToCheckInToday")}
                                            >{tr("reception:today.arrivingSoon")}</span>
                                          )}
                                        </div>
                                        {roomOrders.length > 0 ? (
                                          <span aria-hidden="true" className="w-9 shrink-0" />
                                        ) : occupied ? (
                                          <BedDouble className="size-3.5 shrink-0 text-emerald-200" />
                                        ) : arrivingBooking ? (
                                          <LogIn className="size-3.5 shrink-0 text-sky-600" />
                                        ) : null}
                                      </div>

                                      {/* Status Label (10-11px, font-semibold, uppercase) */}
                                      <div
                                        className={`mt-1 text-[10px] font-semibold uppercase tracking-wider leading-none ${
                                          occupied
                                            ? "text-emerald-200/90"
                                            : isOoo
                                            ? "text-rose-700"
                                            : awaitingStart
                                            ? "text-violet-700"
                                            : isDirty
                                            ? "text-amber-700"
                                            : isCleaning
                                            ? "text-sky-700"
                                            : "text-emerald-700"
                                        }`}
                                      >
                                        {occupied
                                          ? tr("reception:today.occupied")
                                          : isOoo
                                          ? tr("reception:today.maintenance")
                                          : reservedBooking
                                          ? deskBookingStatusLabel(reservedBooking).toLocaleUpperCase(displayLocale())
                                          : isDirty
                                          ? tr("reception:today.needsCleaning")
                                          : isCleaning
                                          ? tr("reception:today.cleaning")
                                          : tr("reception:today.cleanVacant")}
                                      </div>
                                    </div>

                                    {/* Middle Section: Specific per Status */}
                                    {occupied && occupiedBooking ? (
                                      <div className="border-t border-emerald-600/40 pt-1.5 my-1.5 space-y-0.5">
                                        <div className="flex items-center gap-1.5">
                                          <span className="text-[9.5px] font-semibold text-emerald-200/80 w-5.5 shrink-0">{tr("reception:today.in")}</span>
                                          <span className="text-[12.5px] sm:text-[13px] font-bold text-white tabular-nums leading-none">
                                            {formatStayDateDisplay(
                                              occupiedBooking.currentRoomSince ?? occupiedBooking.checkIn,
                                              todayStr,
                                            )}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                          <span className="text-[9.5px] font-semibold text-emerald-200/80 w-5.5 shrink-0">{tr("reception:today.out")}</span>
                                          <span className="text-[12.5px] sm:text-[13px] font-bold text-white tabular-nums leading-none">
                                            {formatStayDateDisplay(
                                              occupiedBooking.checkOut,
                                              todayStr,
                                            )}
                                          </span>
                                        </div>
                                        {staySubInfo ? (
                                          <div className="text-[10px] font-medium text-emerald-100/75 truncate pt-0.5">
                                            {staySubInfo}
                                          </div>
                                        ) : null}
                                      </div>
                                    ) : reservedBooking ? (
                                      <div className="my-1.5 space-y-0.5">
                                        <div className="text-xs font-semibold">{reservedBooking.customer?.fullName ?? tr("reception:today.reservationGuest")}</div>
                                        <div className="text-xs">{formatStayDateDisplay(reservedBooking.checkIn, todayStr)} → {formatStayDateDisplay(reservedBooking.checkOut, todayStr)}</div>
                                        {reservedBooking.roomPaidAmount !== undefined ? (
                                          <div className={`inline-flex rounded-md border px-1.5 py-1 text-[11px] font-semibold ${
                                            Number(reservedBooking.roomPaidAmount) >= Number(reservedBooking.totalRoomAmount)
                                              ? "border-emerald-300 bg-emerald-100 text-emerald-900"
                                              : "border-amber-300 bg-amber-50 text-amber-900"
                                          }`}>
                                            {Number(reservedBooking.roomPaidAmount) >= Number(reservedBooking.totalRoomAmount)
                                              ? tr("reception:today.roomChargePaid")
                                              : Number(reservedBooking.roomPaidAmount) > 0
                                              ? tr("reception:today.partiallyPaid")
                                              : tr("reception:today.roomChargeUnpaid")}
                                          </div>
                                        ) : awaitingOnlinePayment(reservedBooking) ? (
                                          <div className="text-xs">{tr("reception:today.roomChargeUnpaid")}</div>
                                        ) : null}
                                      </div>
                                    ) : isClean ? (
                                      <div className="my-1.5 space-y-0.5">
                                        <div className="text-[11px] font-semibold text-emerald-900/80 tabular-nums">{tr("reception:extendStayDialog.valueNight", { value0: (money(room.roomType.nightlyPrice)) })}</div>
                                        <div className="text-[10px] text-emerald-700/75">{tr("reception:today.upToValueGuests", { value0: (room.roomType.maxGuests) })}</div>
                                      </div>
                                    ) : isDirty || isCleaning ? (
                                      <div className="my-1.5 space-y-0.5">
                                        <div className="text-[10px] font-medium">
                                          {room.openTaskCount > 0
                                            ? tr("reception:today.valueHousekeepingTasks", { value0: (room.openTaskCount) })
                                            : isCleaning
                                            ? tr("reception:today.cleaningInProgress")
                                            : tr("reception:today.awaitingCleaning")}
                                        </div>
                                        <div className="text-[10px] opacity-75">
                                          {isCleaning ? tr("reception:roomState.cleaning") : awaitingStart ? tr("reception:today.assignedAwaitingStart") : tr("reception:today.unassigned")}
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="my-1.5 text-[10px] font-medium opacity-80">{tr("reception:roomState.outOfService")}</div>
                                    )}

                                    {assigneeNames && (
                                      <div className="text-[10px] font-medium truncate" title={assigneeNames}>{tr("reception:today.assignedValue", { value0: (assigneeNames) })}</div>
                                    )}
                                    {/* Bottom: Room Type Name */}
                                    <div
                                      className={`text-[10px] truncate mt-auto pt-1 ${
                                        occupied ? "text-emerald-200/70" : "opacity-75"
                                      }`}
                                    >
                                      {catalogName(room.roomType.name)}
                                    </div>
                                  </button>
                                  {roomOrders.length > 0 && <button type="button" onClick={() => setRequestRoom(room.roomNumber)} aria-label={tr("reception:today.roomValueValuePendingRequests", { value0: (room.roomNumber), value1: (roomOrders.length) })} title={tr("reception:today.viewGuestRequests")} className={`room-request-bell ${occupied ? "room-request-bell--occupied" : ""}`}>
                                    <Bell size={16} strokeWidth={1.7} /><span className="room-request-bell__count">{roomOrders.length > 9 ? "9+" : roomOrders.length}</span>
                                  </button>}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}

                      {shownRooms.length === 0 && (
                        <div className="py-8 text-center text-sm text-zinc-400">{tr("reception:today.noRoomsMatchTheCurrentFilters")}</div>
                      )}
                    </div>
                  )}

                    {stateParam && (
                      <div className="mt-3 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              const next = new URLSearchParams(params);
                              next.delete("state");
                              setParams(next);
                            }}
                            className="font-medium text-brand-700 hover:underline cursor-pointer"
                          >{tr("reception:today.viewAllStatuses")}</button>
                      </div>
                    )}

                    {/* Room Board Legend */}
                    <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-3 text-xs text-zinc-500">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2.5 rounded-full bg-emerald-500" />
                        {tr("reception:roomConditionEditor.cleanVacant")}</span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2.5 rounded-full bg-brand-600" />
                        {tr("reception:roomState.occupied")}</span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2.5 rounded-full bg-amber-500" />
                        {tr("reception:roomState.needsCleaning")}</span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2.5 rounded-full bg-sky-500" />
                        {tr("reception:roomState.cleaning")}</span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2.5 rounded-full bg-rose-500" />
                        {tr("reception:tapeChart.maintenance")}</span>
                    </div>
                  </CardContent>
                </Card>

            {requestRoom && <RoomRequestsDrawer roomNumber={requestRoom} orders={pendingOrders.filter(order => order.roomNumber === requestRoom)} onClose={() => setRequestRoom(null)} />}
            {/* Room Detail & Action Modal Dialog (Centered) */}
            {selectedRoom && (
              <Dialog
                open={Boolean(selectedRoom)}
                onClose={() => setSelectedRoom(null)}
                title={tr("reception:today.roomValueDetailsActions", { value0: (selectedRoom.roomNumber) })}
                className="desk-room-action-modal"
              >
                {(() => {
                  const bookings = selectedRoom.bookings || [];
                  const occupiedBooking = bookings.find(
                    (b) => b && b.status === "CHECKED_IN",
                  );
                  const isDirty = selectedRoom.housekeepingStatus === "DIRTY";
                  const isCleaning = selectedRoom.housekeepingStatus === "CLEANING";
                  const isOoo = selectedRoom.operationalStatus !== "ACTIVE";
                  const reservedBooking = bookings.find(b => ['PENDING', 'CONFIRMED'].includes(b.status) && b.checkIn <= todayStr && b.checkOut > todayStr);
                  const isClean = !occupiedBooking && !reservedBooking && !isDirty && !isCleaning && !isOoo;

                  const roomTypeName = catalogName(selectedRoom.roomType?.name) || "Standard";
                  const nightlyPrice = selectedRoom.roomType?.nightlyPrice || "0";
                  const maxGuests = selectedRoom.roomType?.maxGuests || 2;

                  const scheduleBooking = occupiedBooking ?? reservedBooking ?? bookings
                    .filter(b => ['PENDING', 'CONFIRMED'].includes(b.status) && b.checkOut > todayStr)
                    .sort((a, b) => a.checkIn.localeCompare(b.checkIn))[0];
                  const scheduleStart = scheduleBooking?.checkIn ?? todayStr;
                  const scheduleNights = scheduleBooking
                    ? Math.max(1, Math.round((Date.parse(scheduleBooking.checkOut) - Date.parse(scheduleBooking.checkIn)) / 86400000))
                    : 7;
                  const scheduleDays = Math.ceil(scheduleNights / 7) * 7;
                  const next7Days = Array.from({ length: scheduleDays }, (_, offset) => {
                    const dateStr = shiftDate(scheduleStart, offset);
                    const dObj = new Date(dateStr + "T00:00:00Z");
                    const dayOfWeek = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][dObj.getUTCDay()];
                    const dayOfMonth = dObj.getUTCDate();

                    const isStayNight = !!scheduleBooking && dateStr >= scheduleBooking.checkIn && dateStr < scheduleBooking.checkOut;
                    const bookingOnDate = (isStayNight ? scheduleBooking : undefined) ?? bookings.find(
                      (b) => b && b.status !== "CANCELLED" && b.checkIn <= dateStr && dateStr < b.checkOut,
                    );

                    let dayStatus: "dirty" | "cleaning" | "occupied" | "booked" | "empty";
                    if (dateStr === todayStr) {
                      if (occupiedBooking) dayStatus = "occupied";
                      else if (isDirty) dayStatus = "dirty";
                      else if (isCleaning) dayStatus = "cleaning";
                      else if (bookingOnDate) dayStatus = "booked";
                      else dayStatus = "empty";
                    } else {
                      if (bookingOnDate) {
                        dayStatus = bookingOnDate.status === "CHECKED_IN" ? "occupied" : "booked";
                      } else {
                        dayStatus = "empty";
                      }
                    }

                    return {
                      dateStr,
                      dayOfWeek,
                      dayOfMonth,
                      status: dayStatus,
                      booking: bookingOnDate,
                      isStayNight,
                    };
                  });

                  const vacantNightsCount = next7Days.filter((d) => d.status === "empty").length;
                  const canSelectNight = (date: string) => date >= todayStr && !isOoo &&
                    next7Days.some(d => d.dateStr === date && d.status === 'empty');
                  const selectedNights = nightSelection?.roomId === selectedRoom.id &&
                    nightSelection.dates.every(canSelectNight) ? nightSelection.dates : [];
                  const selectNight = (date: string) => {
                    if (!canSelectNight(date)) return;
                    if (selectedNights.length === 1 && selectedNights[0] === date) {
                      setNightSelection(null);
                      return;
                    }
                    let dates = [date];
                    if (selectedNights.length > 0) {
                      const start = selectedNights[0] < date ? selectedNights[0] : date;
                      const end = selectedNights[0] > date ? selectedNights[0] : date;
                      const range = next7Days.filter(d => d.dateStr >= start && d.dateStr <= end).map(d => d.dateStr);
                      if (range.every(canSelectNight)) dates = range;
                    }
                    setNightSelection({ roomId: selectedRoom.id, dates });
                  };

                  const upcomingBookings = bookings
                    .filter((b) => b && (b.status === "CONFIRMED" || b.status === "PENDING"))
                    .sort((a, b) => (a.checkIn || "").localeCompare(b.checkIn || ""));
                  const nextUpcomingBooking = upcomingBookings[0];

                  return (
                    <div className="drawer-body space-y-4">
                      {/* 1. ROOM HERO IDENTITY CARD */}
                      <div className="rounded-2xl bg-white p-4 sm:p-4.5 border border-zinc-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                        <div className="flex items-center gap-3.5">
                          <div className="w-13 h-13 rounded-2xl bg-emerald-800 text-white font-extrabold text-xl flex items-center justify-center shadow-md shadow-emerald-950/20 ring-4 ring-emerald-50 shrink-0">
                            {selectedRoom.roomNumber}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="text-base sm:text-lg font-bold text-zinc-900 tracking-tight">{tr("reception:cashier.roomValue", { value0: (selectedRoom.roomNumber) })}</h3>
                              <span className="text-xs font-medium text-zinc-600 bg-zinc-100 px-2 py-0.5 rounded-md">{tr("reception:today.floorValue", { value0: (selectedRoom.floor) })}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 mt-1">
                              <span className="font-semibold text-zinc-700 flex items-center gap-1">
                                <BedDouble className="size-3.5 text-zinc-400" />
                                {roomTypeName}
                              </span>
                              <span className="text-zinc-300">•</span>
                              <span className="font-bold text-emerald-800">{tr("reception:today.newReservationRateValueNight", { value0: (money(nightlyPrice)) })}</span>
                              <span className="text-zinc-300">•</span>
                              <span className="flex items-center gap-1 text-zinc-600">
                                <Users className="size-3.5 text-zinc-400" />
                                {tr("common:supplement.maximumGuests", { value0: maxGuests })}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-end">
                          {occupiedBooking ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-900 border border-emerald-200 shadow-2xs">
                              <span className="size-2 rounded-full bg-emerald-600 animate-pulse" />
                              {tr("reception:roomState.occupied")}</span>
                          ) : isOoo ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-800 border border-rose-200 shadow-2xs">
                              <Wrench className="size-3.5 text-rose-600" />
                              {tr("reception:tapeChart.maintenance")}</span>
                          ) : reservedBooking ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 shadow-2xs">
                              <LogIn className="size-3.5 text-indigo-600" />
                              {deskBookingStatusLabel(reservedBooking)}
                            </span>
                          ) : isDirty ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 shadow-2xs">
                              <Broom className="size-3.5 text-amber-600" />
                              {tr("reception:roomState.needsCleaning")}</span>
                          ) : isCleaning ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-sky-50 text-sky-800 border border-sky-200 shadow-2xs">
                              <RefreshCw className="size-3.5 text-sky-600 animate-spin" />
                              {tr("reception:roomState.cleaning")}</span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-teal-50 text-teal-800 border border-teal-200 shadow-2xs">
                              <ShieldCheck className="size-3.5 text-teal-600" />
                              {tr("reception:roomConditionEditor.cleanVacant")}</span>
                          )}
                        </div>
                      </div>

                      {/* 2. OPERATIONAL & HOUSEKEEPING STATUS BANNER */}
                      {isOoo ? (
                        <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3.5 flex items-start gap-3">
                          <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0 mt-0.5">
                            <Wrench className="size-4" />
                          </div>
                          <div>
                            <h4 className="text-xs font-bold text-rose-900">{tr("reception:today.roomTemporarilyBlockedForMaintenanceOutOfOrder")}</h4>
                            <p className="text-xs text-rose-700 mt-0.5">{tr("reception:today.thisRoomIsUndergoingInspectionOrRepairsAndIsTemporarilyUnavailableTo")}</p>
                          </div>
                        </div>
                      ) : (isDirty || isCleaning) ? (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 flex items-center justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                              <Broom className="size-4" />
                            </div>
                            <div>
                              <h4 className="text-xs font-bold text-amber-900">{tr("reception:today.housekeepingValue", { value0: (isCleaning ? tr("common:supplement.cleaningInProgress") : tr("common:supplement.needsCleaning")) })}</h4>
                              <p className="text-xs text-amber-800/90 mt-0.5 leading-relaxed">
                                {selectedRoom.openTaskCount > 0
                                  ? tr("reception:today.valueHousekeepingTasksNeedCompletion", { value0: (selectedRoom.openTaskCount) })
                                  : tr("reception:today.theGuestCheckedOutOrRoutineCleaningIsNeededBeforeTheNext")}
                              </p>
                            </div>
                          </div>
                          <DeskLinkButton
                            variant="secondary"
                            to={housekeepingTarget}
                            onClick={openRoomWork}
                            className="shrink-0 text-xs px-3 py-1.5 bg-white hover:bg-amber-100 border-amber-300 text-amber-900 font-semibold rounded-lg shadow-2xs"
                          >{tr("reception:today.manageRoomCleaning")}</DeskLinkButton>
                        </div>
                      ) : null}

                      {roomWork.isError && (
                        <ErrorState message={tr("reception:today.unableToLoadHousekeepingTasksForThisRoom")} retry={() => void roomWork.refetch()} />
                      )}
                      <RoomConditionEditor key={selectedRoom.id} room={selectedRoom} onSaved={() => setSelectedRoom(null)} />

                      {/* 3. GUEST IN-HOUSE CARD IF OCCUPIED */}
                      {occupiedBooking && (
                        <div className="rounded-2xl border border-emerald-200/90 bg-white p-4 text-xs text-emerald-950 shadow-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-100">
                            <span className="font-bold uppercase tracking-wider text-[11px] text-emerald-900 flex items-center gap-1.5">
                              <Users className="size-3.5 text-emerald-700" />
                              {tr("reception:today.inHouseGuestInformation")}</span>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-zinc-600 bg-zinc-100 px-2 py-0.5 rounded-md border border-zinc-200/80">{tr("reception:today.phoneValue", { value0: (occupiedBooking.customer?.phone || tr("common:supplement.noPhoneNumber")) })}</span>
                              <GuestBadge status={occupiedBooking.status} />
                            </div>
                          </div>

                          <div className="flex items-center gap-3 mt-3.5">
                            <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-800 font-bold text-sm flex items-center justify-center shrink-0 border border-emerald-200">
                              {occupiedBooking.customer?.fullName
                                ? occupiedBooking.customer.fullName.trim().split(" ").slice(-1)[0]?.slice(0, 2).toUpperCase()
                                : "KH"}
                            </div>
                            <div>
                              <strong className="block text-sm sm:text-base font-bold text-zinc-900">
                                {occupiedBooking.customer?.fullName ?? tr("reception:today.walkInGuest")}
                              </strong>
                              <span className="text-[11px] text-zinc-500">{tr("reception:cashier.reservationCodeValue", { value0: (occupiedBooking.reference) })}</span>
                            </div>
                            <div className="room-guest-shortcuts">
                            <DeskLink to={`${base}/bookings/${occupiedBooking.id}`} onClick={() => setSelectedRoom(null)} aria-label={tr("reception:today.reservationDetails")} title={tr("reception:today.reservationDetails")}><FileText className="size-4" /></DeskLink>
                            <button type="button" onClick={() => { setServiceBooking({ ...occupiedBooking, roomNumber: selectedRoom.roomNumber }); setSelectedRoom(null); }} aria-label={tr("reception:today.orderServicesForRoom")} title={tr("reception:today.orderServicesForRoom")}><BellRing className="size-4" /></button>
                          </div>
                          </div>

                          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-3 pt-3 border-t border-zinc-100">
                            <div className="bg-zinc-50 p-2.5 rounded-xl border border-zinc-200/70">
                              <dt className="text-zinc-500 text-[11px] flex items-center gap-1">
                                <Phone className="size-3 text-zinc-400" />
                                {tr("reception:today.phone")}</dt>
                              <dd className="font-semibold text-zinc-800 mt-1 truncate">
                                {occupiedBooking.customer?.phone || tr("reception:today.noPhoneNumber")}
                              </dd>
                            </div>
                            <div className="bg-zinc-50 p-2.5 rounded-xl border border-zinc-200/70">
                              <dt className="text-zinc-500 text-[11px] flex items-center gap-1">
                                <Receipt className="size-3 text-emerald-600" />
                                {tr("reception:today.totalRoomChargesForEntireStay")}</dt>
                              <dd className="font-bold text-emerald-800 mt-1">
                                {money(occupiedBooking.totalRoomAmount)}
                              </dd>
                              <dd className="text-[10px] text-zinc-500 mt-1">{tr("reception:today.valueTotalIncludesExtensions", { value0: (occupiedBooking.nightlyPrice ? tr("common:supplement.priceAtBooking", { value0: money(occupiedBooking.nightlyPrice) }) : '') })}</dd>
                            </div>
                            <div className="bg-zinc-50 p-2.5 rounded-xl border border-zinc-200/70 sm:col-span-1">
                              <dt className="text-zinc-500 text-[11px] flex items-center gap-1">
                                <Calendar className="size-3 text-zinc-400" />
                                {tr("reception:today.currentStay")}</dt>
                              <dd className="font-semibold text-zinc-800 mt-1 text-[11px] leading-tight">
                                <div>{occupiedBooking.currentRoomSince ?? occupiedBooking.checkIn} → {occupiedBooking.checkOut}</div>
                                <div className="text-[10px] text-zinc-500 font-normal">{tr("reception:today.valueGuestsEntireStayValueNights", { value0: (occupiedBooking.guestCount), value1: (occupiedBooking.nights) })}</div>
                              </dd>
                            </div>
                          </dl>
                          <StayHistory bookingId={occupiedBooking.id} />
                        </div>
                      )}

                      {/* Actions for rooms without an in-house guest. */}
                      {!occupiedBooking && <div className="rounded-2xl border border-zinc-200/90 bg-white p-4 space-y-3 shadow-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                            <Sparkles className="size-3.5 text-emerald-600" />
                            {tr("reception:today.availableActions")}</span>
                          <span className="text-[11px] text-zinc-400">{tr("reception:today.roomSpecificActions")}</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {reservedBooking && !occupiedBooking && (
                            <DeskLinkButton
                              to={`${base}/bookings/${reservedBooking.id}`}
                              onClick={() => setSelectedRoom(null)}
                              className="sm:col-span-2 justify-center bg-emerald-700 hover:bg-emerald-800 text-white font-bold py-2.5 rounded-xl shadow-xs"
                            >
                              <LogIn className="size-4 mr-1.5" />
                              {awaitingOnlinePayment(reservedBooking) ? tr("reception:today.viewReservationAwaitingPayment") : tr("reception:checkIn.checkIn")}
                            </DeskLinkButton>
                          )}

                          {isClean && (
                            <Button
                              onClick={() => {
                                const r = selectedRoom;
                                setSelectedRoom(null);
                                setBookingRoom(r);
                              }}
                              className="sm:col-span-2 justify-center bg-emerald-700 hover:bg-emerald-800 text-white font-bold py-2.5 rounded-xl shadow-xs"
                            >
                              <Plus className="size-4 mr-1.5" /> {tr("common:supplement.bookRoomRate", { value0: money(nightlyPrice) })}</Button>
                          )}

                          {!isClean && !occupiedBooking && (
                            <Button
                              onClick={() => {
                                const r = selectedRoom;
                                setSelectedRoom(null);
                                setBookingRoom(r);
                              }}
                              className="sm:col-span-2 justify-center bg-emerald-700 hover:bg-emerald-800 text-white font-bold py-2.5 rounded-xl shadow-xs"
                            >
                              <Plus className="size-4 mr-1.5" /> {tr("reception:today.reserveForAFutureDate")}</Button>
                          )}

                          {(isDirty || isCleaning || selectedRoom.openTaskCount > 0) && (
                            <DeskLinkButton
                              variant="secondary"
                              to={housekeepingTarget}
                              onClick={openRoomWork}
                              className="justify-center py-2.5 rounded-xl font-medium"
                            >
                              <Broom className="size-4 mr-1.5 text-amber-600" /> {tr("reception:today.coordinateHousekeeping")}</DeskLinkButton>
                          )}
                        </div>
                      </div>}

                      {/* 5. UPCOMING 7-DAY MINI TIMELINE */}
                      <div className="rounded-2xl border border-zinc-200/90 bg-white p-4 space-y-3 text-xs shadow-xs">
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                              <Calendar className="size-3.5 text-zinc-400" />
                              {scheduleBooking ? tr("reception:today.stayCalendarRoomCondition") : tr("reception:today.next7Days")}
                            </span>
                            <span className="text-[11px] text-zinc-500 mt-0.5 block">
                              {formatStayDateDisplay(scheduleStart)} → {formatStayDateDisplay(shiftDate(scheduleStart, scheduleDays - 1))}
                              {scheduleBooking && tr("reception:today.valueNightsCheckOutValue", { value0: (scheduleNights), value1: (formatStayDateDisplay(scheduleBooking.checkOut)) })}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-emerald-800">{tr("reception:today.valueAvailableNights", { value0: (vacantNightsCount) })}</span>
                            {selectedNights.length > 0 && <Button variant="secondary" onClick={() => {
                              const dates = { checkIn: selectedNights[0], checkOut: shiftDate(selectedNights[selectedNights.length - 1], 1) };
                              const room = selectedRoom;
                              setSelectedRoom(null);
                              setBookingRoom(room);
                              setBookingDates(dates);
                            }}><Plus className="size-3.5" />{tr("common:supplement.bookNights", { value0: selectedNights.length })}</Button>}
                          </div>
                        </div>

                        <div role="list" aria-label={tr("reception:today.stayNights")} className="grid grid-cols-[repeat(auto-fit,minmax(75px,1fr))] gap-2 text-center">
                          {next7Days.map((d, idx) => {
                            const isToday = d.dateStr === todayStr;
                            const isOccupied = d.status === "occupied";
                            const isBooked = d.status === "booked";
                            const isHk = d.status === "dirty" || d.status === "cleaning";
                            const bgClass = isHk
                              ? "border-amber-300 bg-amber-50 text-amber-900"
                              : isOccupied
                              ? "border-emerald-700 bg-emerald-100 text-emerald-950"
                              : isBooked
                              ? "border-blue-400 bg-blue-50 text-blue-950"
                              : "border-dashed border-zinc-300 bg-white text-zinc-600";
                            const tagLabel = isHk
                              ? tr("reception:roomState.needsCleaning")
                              : isOccupied
                              ? tr("reception:roomState.occupied")
                              : isBooked
                              ? tr("reception:roomState.reserved")
                              : tr("reception:today.available");

                            return (
                              <div
                                key={d.dateStr}
                                role="listitem"
                                aria-current={isToday ? 'date' : undefined}
                                aria-label={`${d.isStayNight ? tr("common:supplement.nightIndex", { value0: idx + 1 }) : ''}${formatStayDateDisplay(d.dateStr)}, ${tagLabel}${isToday ? tr("common:supplement.today") : ''}`}
                                className={`rounded-xl border ${bgClass} ${selectedNights.includes(d.dateStr) ? 'ring-2 ring-sky-600 !bg-sky-100' : ''} ${
                                  isToday ? "ring-2 ring-zinc-800 ring-offset-2 shadow-2xs font-bold" : ""
                                } transition-all`}
                              >
                                <button type="button" className="h-full w-full rounded-xl p-2 disabled:cursor-default enabled:cursor-pointer enabled:hover:bg-emerald-100/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                                  disabled={!canSelectNight(d.dateStr)} aria-pressed={selectedNights.includes(d.dateStr)}
                                  aria-label={tr("reception:today.selectNightValue", { value0: (formatStayDateDisplay(d.dateStr)) })} onClick={() => selectNight(d.dateStr)}>
                                <span className="text-[10px] block font-medium opacity-75">{d.dayOfWeek}</span>
                                <strong className="text-xs block my-0.5">{formatStayDateDisplay(d.dateStr)}</strong>
                                <span className={`mt-1 block rounded px-1 py-1 text-[11px] font-bold ${isOccupied ? 'bg-emerald-700 text-white' : isBooked ? 'bg-blue-600 text-white' : isHk ? 'bg-amber-200 text-amber-950' : ''}`}>{tagLabel}</span>
                                {d.isStayNight && <span className="mt-1 block text-[10px]">{tr("reception:today.nightValue", { value0: (idx + 1) })}</span>}
                                {isBooked && <span className="mt-1 block text-[10px]">{tr("reception:today.notCheckedIn")}</span>}
                                {isToday && <span className="mt-1 inline-block rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] font-bold text-white">{tr("reception:tapeChart.today")}</span>}
                                {selectedNights.includes(d.dateStr) && <span className="block text-[9px] font-bold text-sky-800">{tr("reception:today.selected")}</span>}
                                </button>
                              </div>
                            );
                          })}
                        </div>

                        {!isOoo && <p className="text-[11px] text-zinc-500" aria-live="polite">{selectedNights.length > 0
                          ? tr("reception:today.valueNightsSelectedCheckInValueCheckOutValue", { value0: (selectedNights.length), value1: (formatStayDateDisplay(selectedNights[0])), value2: (formatStayDateDisplay(shiftDate(selectedNights[selectedNights.length - 1], 1))) })
                          : tr("reception:today.chooseAnAvailableNightOrSelectTheFirstAndLastConsecutiveNights")}</p>}
                        {/* Next Booking preview or Empty note */}
                        {nextUpcomingBooking && nextUpcomingBooking.id !== scheduleBooking?.id ? (
                          <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 text-xs flex items-center justify-between">
                            <div>
                              <span className="text-zinc-400 text-[10px] block font-medium">{tr("reception:today.nextArrivingGuest")}</span>
                              <strong className="text-zinc-800">{nextUpcomingBooking.customer?.fullName ?? tr("reception:today.advanceReservationGuest")}</strong>
                              <span className="text-zinc-500 text-[11px] ml-1.5">{tr("reception:today.valueValueValueNights", { value0: (nextUpcomingBooking.checkIn), value1: (nextUpcomingBooking.checkOut), value2: (nextUpcomingBooking.nights) })}</span>
                            </div>
                            <DeskLinkButton
                              variant="secondary"
                              to={`${base}/bookings/${nextUpcomingBooking.id}`}
                              onClick={() => setSelectedRoom(null)}
                              className="text-xs py-1 px-2.5 rounded-lg"
                            >{tr("reception:today.view")}</DeskLinkButton>
                          </div>
                        ) : !scheduleBooking ? (
                          <div className="p-2.5 rounded-xl bg-zinc-50/70 border border-dashed border-zinc-200 text-center text-zinc-500 text-[11px]">{tr("reception:today.thisRoomHasNoReservationsInTheComingWeekReadyForNew")}</div>
                        ) : null}
                      </div>
                      {occupiedBooking && <div className="room-checkout-footer flex gap-2">
                        <Button variant="secondary" onClick={() => { setExtensionBooking({ ...occupiedBooking, roomNumber: selectedRoom.roomNumber }); setSelectedRoom(null); }}>{tr("reception:today.extendStay")}</Button>
                        <DeskLinkButton to={`${base}/bookings/${occupiedBooking.id}/billing`} onClick={() => setSelectedRoom(null)} className="w-full justify-center"><Receipt className="size-4" /> {tr("reception:today.checkOutInvoice")}</DeskLinkButton>
                      </div>}
                    </div>
                  );
                })()}
              </Dialog>
            )}

            {extensionBooking && <ExtendStayDialog booking={extensionBooking} onClose={() => setExtensionBooking(null)} />}
            {serviceBooking && <CreateServiceOrder booking={serviceBooking} onClose={() => setServiceBooking(null)} onCreated={() => { setServiceBooking(null); void refresh(); }} />}

            {/* Unified Booking Modal */}
            {bookingRoom && <UnifiedBookingModal
              open={Boolean(bookingRoom)}
              onClose={() => setBookingRoom(null)}
              room={bookingRoom}
              initialCheckIn={bookingDates?.checkIn ?? todayStr}
              initialCheckOut={bookingDates?.checkOut ?? shiftDate(todayStr, 1)}
              initialGuests={2}
              onSuccess={() => {
                setBookingRoom(null);
                const next = new URLSearchParams(params);
                next.delete('mode');
                next.delete('roomId');
                setParams(next, { replace: true });
                void roomsQuery.refetch();
                void query.refetch();
              }}
            />}
          </>
        )
      )}
    </div>
  );
}
