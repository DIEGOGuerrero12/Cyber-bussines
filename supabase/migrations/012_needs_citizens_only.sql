-- Solo la ciudadanía reporta necesidades (la administración puede, para datos de demostración).
-- Instituciones y empresas atienden los reportes; no los crean.
drop policy if exists needs_insert on public.needs;
create policy needs_insert on public.needs for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and (public.is_admin() or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'ciudadano'))
  );
