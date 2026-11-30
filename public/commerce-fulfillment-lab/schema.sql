create table fulfillment (
    order_id uuid primary key,
    packed_at timestamp with time zone not null
);
