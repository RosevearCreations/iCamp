import { inputs, replay } from "./replay.mjs";
import { authorizeFolder293, scope293 } from "./folder-import.mjs";
import { currentImportPool293, withImportPool293 } from "./request-pool.mjs";
import { operationCounts293 } from "./operation-counts.mjs";

// Only the fictional simulation table is searchable. No operational or account data.
export async function readSimulation293(
  session,
  category,
  term,
  rehearse = false,
) {
  return withImportPool293(async () => {
    if (!(await authorizeFolder293(session))) return null;
    const { campgroundId, organizationId } = scope293;
    const section =
      typeof category === "string" &&
      Object.hasOwn(operationCounts293, category)
        ? category
        : "bookings";
    const search = typeof term === "string" ? term.trim().slice(0, 80) : "";
    const result = await currentImportPool293().query(
      `with scoped as (
 select x.section,x.fixture_id,x.payload,x.source_name from icamp_private.camp_rosevear_operations293 x
 join public.campgrounds c on c.id=x.campground_id and c.organization_id=x.organization_id
 where c.id=$1 and c.organization_id=$2 and c.slug='camp-rosevear-sample'
 and c.lifecycle_state='inactive' and c.archived_at is null and x.payload @> '{"fictional":true}'
 ), totals as (select section,count(*)::int n from scoped group by section)
 select (select jsonb_object_agg(section,examples) from (
 select section,jsonb_agg(payload order by fixture_id) examples from scoped
 where section=any($5::text[]) group by section
 ) samples) simulation,
 (select jsonb_object_agg(section,n) from totals) counts,
 (select jsonb_agg(s order by s.fixture_id) from scoped s where
 case when $4::text='' then section=$3 else strpos(lower(payload::text),lower($4))>0 end) matches`,
      [campgroundId, organizationId, section, search, rehearse ? inputs : []],
    );
    const { counts, matches } = result.rows[0];
    return {
      section,
      search,
      sections: Object.entries(operationCounts293).map(([name, expected]) => ({
        name,
        expected,
        actual: counts?.[name] ?? 0,
      })),
      checks: rehearse
        ? replay(campgroundId, result.rows[0].simulation ?? {})
        : [],
      records: matches ?? [],
    };
  });
}
