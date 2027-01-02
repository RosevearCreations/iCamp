-- Fictional Wi-Fi lifecycle and device-limit rehearsal; no provider calls.
create sequence icamp_private.rosevear_wifi_seq316;
revoke all on sequence icamp_private.rosevear_wifi_seq316 from public,icamp_app;
create table icamp_private.rosevear_wifi_events316(
 request_id uuid primary key,
 entitlement_id text not null references icamp_private.camp_rosevear_operations293(fixture_id),
 action text not null check(action in ('activate','revoke','expire','attempt')),
 exercise_at timestamptz not null,
 device_reference text check(device_reference ~ '^SIM-DEVICE-[0-9]{1,4}$'),
 outcome text not null,
 sequence bigint not null unique,
 recorded_by uuid not null,
 recorded_at timestamptz not null default statement_timestamp(),
 provider_activation boolean not null default false check(not provider_activation),
 check((action='attempt')=(device_reference is not null))
);
alter table icamp_private.rosevear_wifi_events316 enable row level security;
revoke all on icamp_private.rosevear_wifi_events316 from public,icamp_app;
create index rosevear_wifi_entitlement316 on icamp_private.rosevear_wifi_events316(entitlement_id,sequence desc);
create function icamp_private.guard_rosevear_wifi316() returns trigger language plpgsql set search_path='' as $$
declare source jsonb; pkg jsonb; previous_action text; current_state text; last_at timestamptz; start_at timestamptz; stop_at timestamptz; limit_devices integer; used integer;
begin
 if tg_op<>'INSERT' then raise exception 'Wi-Fi exercise history is append-only';end if;
 perform id from public.campgrounds where id='a8500000-0000-4000-8000-000000000002'
 and organization_id='a8500000-0000-4000-8000-000000000001' and slug='camp-rosevear-sample' and lifecycle_state='inactive' and archived_at is null for share;
 if not found then raise exception 'Demo Wi-Fi unavailable';end if;
 select payload into source from icamp_private.camp_rosevear_operations293 where fixture_id=new.entitlement_id and section='wifi_entitlements' and payload @> '{"fictional":true,"simulation":true,"provider_activation":false}' for update;
 if not found then raise exception 'Invalid fictional entitlement';end if;
 select payload into pkg from icamp_private.camp_rosevear_operations293 where fixture_id=source->>'package_id' and section='wifi_packages' and payload @> '{"fictional":true,"enabled_demo":true,"provider_activation":false}' for share;
 if not found then raise exception 'Fictional package unavailable';end if;
 start_at:=(source->>'start_at')::timestamptz;stop_at:=(source->>'end_at')::timestamptz;limit_devices:=(pkg->>'device_limit')::int;
 if start_at is null or stop_at is null or start_at>=stop_at or limit_devices is null or limit_devices<1 then raise exception 'Entitlement requires reconciliation';end if;
 select action into previous_action from icamp_private.rosevear_wifi_events316 where entitlement_id=new.entitlement_id and action<>'attempt' order by sequence desc limit 1;
 current_state:=case previous_action when 'activate' then 'active_demo' when 'revoke' then 'revoked_demo' when 'expire' then 'expired_demo' else source->>'state' end;
 select max(exercise_at) into last_at from icamp_private.rosevear_wifi_events316 where entitlement_id=new.entitlement_id;
 if last_at is not null and new.exercise_at<last_at then raise exception 'Exercise time precedes recorded history';end if;
 if new.action='activate' and current_state='pending_demo' and new.exercise_at>=start_at and new.exercise_at<stop_at then new.outcome:='activated_demo';
 elsif new.action='revoke' and current_state in ('pending_demo','active_demo') then new.outcome:='revoked_demo';
 elsif new.action='expire' and current_state='active_demo' and new.exercise_at>=stop_at then new.outcome:='expired_demo';
 elsif new.action='attempt' then
  if current_state is distinct from 'active_demo' then new.outcome:='deny_state';
  elsif new.exercise_at<start_at or new.exercise_at>=stop_at then new.outcome:='deny_expired_or_inactive';
  else
   select count(distinct device_reference)::int into used from icamp_private.rosevear_wifi_events316 where entitlement_id=new.entitlement_id and action='attempt' and outcome='allow_simulated';
   if exists(select 1 from icamp_private.rosevear_wifi_events316 where entitlement_id=new.entitlement_id and action='attempt' and outcome='allow_simulated' and device_reference=new.device_reference) or used<limit_devices
   then new.outcome:='allow_simulated';else new.outcome:='deny_device_limit';end if;
  end if;
 else raise exception 'Invalid simulated entitlement transition';end if;
 new.sequence:=nextval('icamp_private.rosevear_wifi_seq316'::regclass);
 return new;
end $$;
create trigger guard_rosevear_wifi316 before insert or update or delete on icamp_private.rosevear_wifi_events316 for each row execute function icamp_private.guard_rosevear_wifi316();
revoke all on function icamp_private.guard_rosevear_wifi316() from public,icamp_app;
