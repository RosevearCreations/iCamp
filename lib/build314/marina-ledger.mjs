const nights = "icamp_private.rosevear_berth_nights293",
  cancellations = "icamp_private.rosevear_berth_cancellations314";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function marinaLedger314(client, actor, input = null) {
  if (!input)
    return {
      stays: (
        await client.query(
          `select booking_id,berth_id,boat_id,min(night)::text arrival,(max(night)+1)::text departure,count(*)::int nights from ${nights} group by booking_id,berth_id,boat_id order by min(night),booking_id`,
        )
      ).rows,
      cancelled: (
        await client.query(
          `select booking_id,berth_id,boat_id,arrival::text,departure::text,night_count,cancelled_at::text stamp from ${cancellations} order by cancelled_at desc,booking_id limit 100`,
        )
      ).rows,
    };
  const { bookingId, requestId } = input;
  if (!uuid.test(bookingId ?? "") || !uuid.test(requestId ?? ""))
    return "invalid";
  // Lock the exact saved stay; first cancellation and release are atomic.
  await client.query(
    `select booking_id from ${nights} where booking_id=$1 order by night for update`,
    [bookingId],
  );
  const old = (
    await client.query(
      `select booking_id,request_id,cancelled_by from ${cancellations} where booking_id=$1 or request_id=$2`,
      [bookingId, requestId],
    )
  ).rows;
  if (old.length)
    return old.length === 1 &&
      old[0].booking_id === bookingId &&
      old[0].request_id === requestId &&
      old[0].cancelled_by === actor
      ? "replayed"
      : "conflict";
  const stay = (
    await client.query(
      `select count(*)::int nights from ${nights} where booking_id=$1`,
      [bookingId],
    )
  ).rows[0];
  if (!stay.nights) return "invalid";
  await client.query(
    `insert into ${cancellations}(booking_id,request_id,cancelled_by) values($1,$2,$3)`,
    [bookingId, requestId, actor],
  );
  return "cancelled";
}
