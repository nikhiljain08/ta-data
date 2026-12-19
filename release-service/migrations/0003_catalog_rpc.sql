-- The edge function reads the catalog through this function, so the releases schema never has to be exposed over the API.
create or replace function public.release_catalog(p_channel text, p_platform text)
returns table (component text, version text, storage_path text, size_bytes bigint, sha256 text, signature text, key_id text, requires jsonb, provides jsonb, notes text)
language sql
security definer
set search_path = ''
as $$
  select r.component, r.version, r.storage_path, r.size_bytes, r.sha256, r.signature, r.key_id, r.requires, r.provides, r.notes
  from releases.releases r
  where r.channel = p_channel and r.platform = p_platform and not r.yanked
$$;
revoke all on function public.release_catalog(text, text) from public, anon, authenticated;
grant execute on function public.release_catalog(text, text) to service_role;
