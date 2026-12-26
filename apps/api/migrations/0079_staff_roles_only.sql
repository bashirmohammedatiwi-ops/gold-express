-- التاجر والشريك يدخلان من تطبيق التاجر بحسابات أخرى. دوراهما هنا من أول المشروع، ولا عمل لهما
do $$ begin
  if exists (select 1 from users u join roles r on r.key = u.role where not r.is_staff) then
    raise exception 'users still hold the merchant or partner role: give them another role first';
  end if;
end $$;
--> statement-breakpoint
delete from role_scopes where role in (select key from roles where not is_staff);
--> statement-breakpoint
delete from roles where not is_staff;
--> statement-breakpoint
update roles set grants = array_remove(array_remove(grants, 'merchant'), 'partner')
  where grants && '{merchant,partner}';
--> statement-breakpoint
-- كل من له دور موظف عندنا، ومن سواهم لا دور لهم
create or replace function app_is_staff() returns boolean language sql stable
  as $$ select exists (select 1 from roles where key = app_role()) $$;
--> statement-breakpoint
create or replace function app_may(p_permissions text[]) returns boolean language sql stable
  as $$ select coalesce(app_scope() = 'system'
    or (select p_permissions && permissions from roles where key = app_role()),
    false) $$;
--> statement-breakpoint
ALTER TABLE "roles" DROP COLUMN "is_staff";
