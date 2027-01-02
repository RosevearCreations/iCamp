const fixtures = "icamp_private.camp_rosevear_operations293";
const transfers = "icamp_private.rosevear_stock_transfers308";
export const bins308 = ["central", "maintenance", "camp_store"];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function balances(client) {
  return (
    await client.query(`
    with original as(select payload->>'material_id' id,
     coalesce(sum((payload->>'quantity_delta')::bigint) filter(where payload->>'kind'='opening'),0)::int opening,
     sum((payload->>'quantity_delta')::bigint)::int baseline from ${fixtures} where section='stock_movements' group by 1),
    added as(select material_id id,sum(quantity)::int added from icamp_private.rosevear_purchase_receipts306 group by 1),
    net as(select material_id id,
     sum((case when to_bin='central' then quantity else 0 end)-(case when from_bin='central' then quantity else 0 end))::int central,
     sum((case when to_bin='maintenance' then quantity else 0 end)-(case when from_bin='maintenance' then quantity else 0 end))::int maintenance,
     sum((case when to_bin='camp_store' then quantity else 0 end)-(case when from_bin='camp_store' then quantity else 0 end))::int camp_store
     from ${transfers} group by 1)
    select f.fixture_id id,f.payload->>'name' name,f.payload->>'sku' sku,f.payload->>'unit' unit,
     (f.payload->>'reorder_level')::int reorder_level,(f.payload->>'closing_qty')::int imported,
     coalesce(a.added,0) added,coalesce(o.baseline,0)+coalesce(a.added,0)+coalesce(n.central,0) central,
     coalesce(n.maintenance,0) maintenance,coalesce(n.camp_store,0) camp_store,
     coalesce((f.payload->>'opening_qty')::int=o.opening and (f.payload->>'closing_qty')::int=o.baseline and o.baseline>=0,false) reconciled
     from ${fixtures} f left join original o on o.id=f.fixture_id left join added a on a.id=f.fixture_id
     left join net n on n.id=f.fixture_id where f.section='materials' and f.payload @> '{"fictional":true}' order by f.fixture_id
  `)
  ).rows;
}
export async function stockLedger308(client, actor, input = null) {
  if (!input) {
    const stock = await balances(client);
    const recent = (
      await client.query(
        `select request_id,material_id,from_bin,to_bin,quantity,recorded_by,recorded_at::text stamp from ${transfers} order by recorded_at desc,request_id limit 100`,
      )
    ).rows;
    return { stock, recent };
  }
  const { requestId, materialId, from, to, quantity } = input;
  if (
    !uuid.test(requestId ?? "") ||
    !/^CR-T-MATERIALS-[0-9]+$/.test(materialId ?? "") ||
    !bins308.includes(from) ||
    !bins308.includes(to) ||
    from === to ||
    !/^[1-9][0-9]{0,6}$/.test(quantity ?? "") ||
    Number(quantity) > 1000000
  )
    return "invalid";
  const row = (
    await client.query(
      `select fixture_id from ${fixtures} where fixture_id=$1 and section='materials' and payload @> '{"fictional":true}' for update`,
      [materialId],
    )
  ).rows[0];
  if (!row) return "invalid";
  const old = (
    await client.query(
      `select material_id,from_bin,to_bin,quantity,recorded_by from ${transfers} where request_id=$1`,
      [requestId],
    )
  ).rows[0];
  if (old)
    return old.material_id === materialId &&
      old.from_bin === from &&
      old.to_bin === to &&
      old.quantity === Number(quantity) &&
      old.recorded_by === actor
      ? "replayed"
      : "conflict";
  const stock = (await balances(client)).find((x) => x.id === materialId);
  if (!stock?.reconciled) return "reconcile";
  if (stock[from] < Number(quantity)) return "insufficient";
  await client.query(
    `insert into ${transfers}(request_id,material_id,from_bin,to_bin,quantity,recorded_by) values($1,$2,$3,$4,$5,$6)`,
    [requestId, materialId, from, to, Number(quantity), actor],
  );
  return "transferred";
}
