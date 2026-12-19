-- Publishing and yanking go through these, callable only with the service role (the releases schema is not exposed over the API).
create or replace function public.release_publish(
  p_component text, p_version text, p_channel text, p_platform text, p_storage_path text, p_size bigint,
  p_sha256 text, p_signature text, p_key_id text, p_requires jsonb, p_provides jsonb, p_notes text)
returns uuid language sql security definer set search_path = '' as $$
  insert into releases.releases (component, version, channel, platform, storage_path, size_bytes, sha256, signature, key_id, requires, provides, notes)
  values (p_component, p_version, p_channel, p_platform, p_storage_path, p_size, p_sha256, p_signature, p_key_id, p_requires, p_provides, p_notes)
  returning id
$$;
create or replace function public.release_yank(p_component text, p_version text, p_channel text, p_platform text, p_yanked boolean)
returns integer language sql security definer set search_path = '' as $$
  with u as (update releases.releases set yanked = p_yanked
    where component = p_component and version = p_version and channel = p_channel and platform = p_platform returning 1)
  select count(*)::int from u
$$;
revoke all on function public.release_publish(text, text, text, text, text, bigint, text, text, text, jsonb, jsonb, text) from public, anon, authenticated;
revoke all on function public.release_yank(text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.release_publish(text, text, text, text, text, bigint, text, text, text, jsonb, jsonb, text) to service_role;
grant execute on function public.release_yank(text, text, text, text, boolean) to service_role;
grant insert, update on releases.releases to service_role;
