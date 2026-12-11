import { createHash } from "node:crypto";
import { appendAuditEvent } from "../audit/postgres.mjs";
import { getCampgroundAuthorization } from "../authz/postgres.mjs";
import {
  normalizeGuestProfileInput,
  normalizeGuestVehicleInput,
} from "../guest-profile/core.mjs";
import { authorizeFolder293, scope293 } from "./folder-import.mjs";
import { currentImportPool293, withImportPool293 } from "./request-pool.mjs";

export const guestSourceSha293 =
  "2239b1d41596ec2817c9c76c63d58bdb388410cfcaba009441de43746bd42585";

export function fixtureUuid293(key) {
  const hex = createHash("sha256")
    .update("camp-rosevear:CR-OPS-300-V1:" + key)
    .digest("hex");
  return (
    hex.slice(0, 8) +
    "-" +
    hex.slice(8, 12) +
    "-5" +
    hex.slice(13, 16) +
    "-a" +
    hex.slice(17, 20) +
    "-" +
    hex.slice(20, 32)
  );
}

export function decodeOperationalGuests293(raw) {
  if (
    typeof raw !== "string" ||
    createHash("sha256").update(raw).digest("hex") !== guestSourceSha293
  )
    throw new Error("Use the exact approved fictional guest import file.");
  const data = JSON.parse(raw);
  if (data.guests.length !== 96 || data.guest_vehicle_profiles.length !== 96)
    throw new Error("Guest fixture totals differ.");
  const vehicles = new Map(
    data.guest_vehicle_profiles.map((v) => [v.guest_id, v]),
  );
  if (vehicles.size !== 96 || new Set(data.guests.map((g) => g.id)).size !== 96)
    throw new Error("Duplicate fixture identities.");
  return data.guests.map((g) => {
    const v = vehicles.get(g.id);
    if (
      !g.fictional ||
      g.contact_allowed !== false ||
      g.account_state !== "fixture_only" ||
      !/^camper[0-9]{3}@camp-rosevear\.invalid$/u.test(g.email) ||
      g.phone ||
      !v?.fictional
    )
      throw new Error("Only contact-disabled fictional guests are accepted.");
    const kinds = {
      car: "car",
      pickup: "truck",
      SUV: "suv",
      motorhome: "other",
    };
    if (!Object.hasOwn(kinds, v.vehicle_type))
      throw new Error("Unsupported vehicle fixture type.");
    return {
      guestId: fixtureUuid293(g.id),
      vehicleId: fixtureUuid293(v.id),
      guestFixture: g,
      vehicleFixture: v,
      profile: normalizeGuestProfileInput({
        firstName: g.given_name,
        lastName: g.family_name,
        contactEmail: g.email,
        preferredContactChannel: "none",
        saveStayPreferences: false,
        allowStaffProfileLookup: true,
      }),
      vehicle: normalizeGuestVehicleInput({
        nickname: v.vehicle_reference,
        vehicleKind: kinds[v.vehicle_type],
        modelYear: v.model_year,
        notes: "Fictional " + v.vehicle_type + "; not a registered vehicle.",
      }),
    };
  });
}

export async function importOperationalGuests293(session, raw) {
  return withImportPool293(async () => {
    if (!(await authorizeFolder293(session)))
      throw new Error("Private campground authorization required.");
    const { campgroundId: camp, organizationId: org } = scope293;
    const actor = session.user.id;
    const auth = await getCampgroundAuthorization(actor, camp);
    if (!auth?.permissions.includes("guest.manage"))
      throw new Error("Guest management permission required.");
    const plan = decodeOperationalGuests293(raw);
    const client = await currentImportPool293().connect();
    try {
      await client.query("begin");
      await client.query("select pg_advisory_xact_lock(hashtext($1))", [
        camp + ":operational-guests293",
      ]);
      const scope = await client.query(
        `select id from public.campgrounds
         where id=$1 and organization_id=$2
           and slug='camp-rosevear-sample' and lifecycle_state='inactive'
         for update`,
        [camp, org],
      );
      if (scope.rowCount !== 1)
        throw new Error("Private sample scope changed.");
      await client.query("set local role icamp_app");
      await client.query("select set_config('icamp.user_id',$1,true)", [actor]);
      const permission = await client.query(
        "select icamp_private.has_campground_permission($1,'guest.manage') allowed",
        [camp],
      );
      if (!permission.rows[0]?.allowed)
        throw new Error("Guest management permission required.");
      const existing = await client.query(
        `select id,contact_email,user_account_id,preferred_contact_channel
         from public.guest_profiles where campground_id=$1 and organization_id=$2`,
        [camp, org],
      );
      const existingVehicles = await client.query(
        `select id,guest_profile_id,nickname from public.guest_vehicle_profiles
         where campground_id=$1 and organization_id=$2`,
        [camp, org],
      );
      if (existing.rowCount || existingVehicles.rowCount) {
        const guests = new Map(existing.rows.map((g) => [g.id, g]));
        const vehicles = new Map(existingVehicles.rows.map((v) => [v.id, v]));
        const receipts = await client.query(
          `select count(*)::int n from public.guest_profile_events
           where campground_id=$1 and organization_id=$2
             and source_channel='import'
             and metadata->>'sourceSha256'=$3`,
          [camp, org, guestSourceSha293],
        );
        if (
          guests.size !== 96 ||
          vehicles.size !== 96 ||
          receipts.rows[0].n !== 192 ||
          !plan.every((p) => {
            const g = guests.get(p.guestId);
            const v = vehicles.get(p.vehicleId);
            return (
              g?.contact_email === p.profile.contactEmail &&
              g.user_account_id === null &&
              g.preferred_contact_channel === "none" &&
              v?.guest_profile_id === p.guestId &&
              v.nickname === p.vehicle.nickname
            );
          })
        )
          throw new Error(
            "Existing guest records require reconciliation; no overwrite.",
          );
        await client.query("commit");
        return { guests: 96, vehicles: 96, reused: true };
      }
      for (const p of plan) {
        await client.query(
          `insert into public.guest_profiles
           (id,organization_id,campground_id,first_name,last_name,contact_email,
            preferred_contact_channel,save_stay_preferences,allow_staff_profile_lookup,
            created_by_user_id,updated_by_user_id)
           values($1,$2,$3,$4,$5,$6,'none',false,true,$7,$7)`,
          [
            p.guestId,
            org,
            camp,
            p.profile.firstName,
            p.profile.lastName,
            p.profile.contactEmail,
            actor,
          ],
        );
        await client.query(
          `insert into public.guest_vehicle_profiles
           (id,organization_id,campground_id,guest_profile_id,nickname,vehicle_kind,
            model_year,notes,created_by_user_id,updated_by_user_id)
           values($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)`,
          [
            p.vehicleId,
            org,
            camp,
            p.guestId,
            p.vehicle.nickname,
            p.vehicle.vehicleKind,
            p.vehicle.modelYear,
            p.vehicle.notes,
            actor,
          ],
        );
        for (const [kind, fixture] of [
          ["profile_created", p.guestFixture],
          ["vehicle_saved", p.vehicleFixture],
        ]) {
          await client.query(
            `insert into public.guest_profile_events
             (organization_id,campground_id,guest_profile_id,event_kind,
              source_channel,summary,metadata,actor_user_id)
             values($1,$2,$3,$4,'import','Private fictional fixture import',$5::jsonb,$6)`,
            [
              org,
              camp,
              p.guestId,
              kind,
              JSON.stringify({
                sourceSha256: guestSourceSha293,
                fixtureId: fixture.id,
                source: fixture,
              }),
              actor,
            ],
          );
        }
      }
      await client.query("set constraints all immediate");
      await client.query("reset role");
      await appendAuditEvent(client, {
        actorUserId: actor,
        actorSessionId: session.sessionId,
        organizationId: org,
        campgroundId: camp,
        actionKey: "guest.profile.save",
        permissionKey: "guest.manage",
        riskLevel: "elevated",
        reason: "Import approved private fictional guest fixtures.",
        subjectType: "campground",
        subjectId: camp,
        assuranceLevel: session.assuranceLevel,
        metadata: {
          sourceSha256: guestSourceSha293,
          guests: 96,
          vehicles: 96,
        },
      });
      await client.query("commit");
      return { guests: 96, vehicles: 96, reused: false };
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  });
}

export async function readOperationalGuestReceipt293(session) {
  return withImportPool293(async () => {
    if (!(await authorizeFolder293(session))) return null;
    const { campgroundId: camp, organizationId: org } = scope293;
    const actor = session.user.id;
    const auth = await getCampgroundAuthorization(actor, camp);
    if (!auth?.permissions.includes("guest.manage")) return null;
    const client = await currentImportPool293().connect();
    try {
      await client.query("begin read only");
      await client.query("set local role icamp_app");
      await client.query("select set_config('icamp.user_id',$1,true)", [actor]);
      const result = await client.query(
        `with receipt as (
           select e.guest_profile_id, e.event_kind, e.metadata->>'fixtureId' fixture_id
           from public.guest_profile_events e
           where e.campground_id=$1 and e.organization_id=$2
             and e.source_channel='import'
             and e.metadata->>'sourceSha256'=$3
         )
         select
           (select count(distinct g.id)::int from receipt r
            join public.guest_profiles g on g.id=r.guest_profile_id
              and g.campground_id=$1 and g.organization_id=$2
            where r.event_kind='profile_created'
              and g.user_account_id is null and g.preferred_contact_channel='none'
              and g.profile_state='active') guests,
           (select count(distinct v.id)::int from receipt r
            join public.guest_vehicle_profiles v on v.guest_profile_id=r.guest_profile_id
              and v.campground_id=$1 and v.organization_id=$2
            where r.event_kind='vehicle_saved' and v.profile_state='active') vehicles,
           (select count(*)::int from receipt) events,
           (select count(distinct fixture_id)::int from receipt) fixtures`,
        [camp, org, guestSourceSha293],
      );
      await client.query("commit");
      const row = result.rows[0];
      return {
        guests: row.guests,
        vehicles: row.vehicles,
        events: row.events,
        complete:
          row.guests === 96 &&
          row.vehicles === 96 &&
          row.events === 192 &&
          row.fixtures === 192,
      };
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  });
}
