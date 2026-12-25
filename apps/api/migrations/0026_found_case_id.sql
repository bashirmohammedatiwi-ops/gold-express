-- ترجع رقم القضية التي أغلقتها، ليُنقل ما بقي فيها من تعويض. null إذا لم تكن لها قضية
drop function close_found_case(bigint, text);
--> statement-breakpoint
create function close_found_case(p_shipment bigint, p_kind text) returns integer
  language plpgsql security definer set search_path = public as $$
declare
  v_case integer;
begin
  if not app_may(array['shipments.carry', 'shipments.store', 'couriers.witness',
    'shipments.resolve', 'shipments.force_deliver']) then
    raise exception 'not allowed';
  end if;
  update cases set closed_at = now(), closed_by = app_user_id(), outcome = 'found',
    stage = 'closed', waiting_for = null, waiting_since = null
  where shipment_id = p_shipment and kind = p_kind and closed_at is null
  returning id into v_case;
  if v_case is not null then
    insert into case_events (case_id, kind, actor_id, actor_name)
    select v_case, 'closed', app_user_id(),
      (select u.full_name from users u where u.id = app_user_id());
  end if;
  return v_case;
end $$;
--> statement-breakpoint
revoke all on function close_found_case(bigint, text) from public;
--> statement-breakpoint
grant execute on function close_found_case(bigint, text) to dahab_app;
