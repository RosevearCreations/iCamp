// Private fictional supplier/order snapshot, derived from source and durable receipts.
// Never enables ordering or communicates with suppliers.
export async function orderSummary307(client) {
  const suppliers = (
    await client.query(`
    select fixture_id id,payload->>'name' name,(payload->>'terms_days')::int terms_days,
      payload->>'status' status, coalesce((payload->>'ordering_enabled')::boolean,false) ordering_enabled
    from icamp_private.camp_rosevear_operations293
    where section='suppliers' and payload @> '{"fictional":true}' order by fixture_id
  `)
  ).rows;
  const orders = (
    await client.query(`
    with receiving as (
      select line_id,sum(quantity)::bigint qty from icamp_private.rosevear_purchase_receipts306 group by line_id
    ), prior as (
      select payload->>'purchase_order_line_id' line_id,sum((payload->>'quantity')::bigint) qty
      from icamp_private.camp_rosevear_operations293 where section='purchase_receipts' group by 1
    ), lines as (
      select l.payload->>'purchase_order_id' order_id,count(*)::int lines,
        sum((l.payload->>'line_total_cents')::bigint)::text computed_cents,
        sum((l.payload->>'ordered_qty')::bigint)::int ordered,
        sum((l.payload->>'received_qty')::bigint)::int imported,
        coalesce(sum(r.qty),0)::int added,
        count(*) filter(where coalesce(prior.qty,0)<>(l.payload->>'received_qty')::bigint or (l.payload->>'line_total_cents') is null)::int discrepancies
      from icamp_private.camp_rosevear_operations293 l left join receiving r on r.line_id=l.fixture_id
      left join prior on prior.line_id=l.fixture_id
      where l.section='purchase_order_lines' and l.payload @> '{"fictional":true}' group by 1
    )
    select p.fixture_id id,p.payload->>'supplier_id' supplier_id,p.payload->>'status' imported_status,
      p.payload->>'ordered_on' ordered_on,p.payload->>'expected_on' expected_on,
      p.payload->>'total_cents' total_cents,coalesce(l.computed_cents,'0') computed_cents,
      coalesce(l.lines,0) lines,coalesce(l.ordered,0) ordered,coalesce(l.imported,0) imported,coalesce(l.added,0) added,
      case when s.fixture_id is null or l.lines is null or l.computed_cents is distinct from p.payload->>'total_cents'
        or l.discrepancies<>0 or l.imported+l.added>l.ordered then 'reconcile'
        when p.payload->>'status'='cancelled' and l.added=0 then 'cancelled'
        when p.payload->>'status' not in ('ordered','partial','received') then 'reconcile'
        when l.imported+l.added=l.ordered then 'received'
        when p.payload->>'status'='received' then 'reconcile'
        when l.imported+l.added>0 then 'partial'
        else 'ordered' end lifecycle
    from icamp_private.camp_rosevear_operations293 p left join lines l on l.order_id=p.fixture_id
    left join icamp_private.camp_rosevear_operations293 s on s.fixture_id=p.payload->>'supplier_id'
      and s.section='suppliers' and s.payload @> '{"fictional":true}'
    where p.section='purchase_orders' and p.payload @> '{"fictional":true}' order by p.fixture_id
  `)
  ).rows;
  return { suppliers, orders };
}
