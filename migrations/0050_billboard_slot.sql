-- Where along the road an admin wants a billboard: 1 is the first sign out of town, 2 the next,
-- and so on. NULL means wherever there is room.

ALTER TABLE billboards ADD COLUMN slot INTEGER;
