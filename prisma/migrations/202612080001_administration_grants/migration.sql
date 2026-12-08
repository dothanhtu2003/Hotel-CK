DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hotel_runtime') THEN
    GRANT INSERT ON hotel.room_types, hotel.rooms TO hotel_runtime;
    GRANT UPDATE (role, status) ON hotel.users TO hotel_runtime;
    GRANT UPDATE (nightly_price, updated_at) ON hotel.room_types TO hotel_runtime;
    GRANT UPDATE (current_price) ON hotel.services TO hotel_runtime;
  END IF;
END $$;
