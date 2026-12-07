UPDATE hotel.room_types AS room_type
SET nightly_price = rate.nightly_price
FROM (VALUES ('Single', 300000), ('Standard', 300000), ('Deluxe', 500000), ('Suite', 700000))
  AS rate(name, nightly_price)
WHERE room_type.name = rate.name
  AND room_type.nightly_price IS DISTINCT FROM rate.nightly_price;
