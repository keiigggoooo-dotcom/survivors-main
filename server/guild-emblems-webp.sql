-- Apply once after guild-emblems.sql. Keep previously approved and pending
-- 24px artwork readable, but accept only 64px lossless WebP on new submissions.
begin;
set local lock_timeout='3s';

-- Retain the legacy check for existing rows, including on unrelated updates.
create function ro_guard.legacy_guild_pixels(p text) returns boolean
language sql immutable strict set search_path='' as $$
  select octet_length(p)=444 and p !~ '[^A-Za-z0-9+/]' and right(p,384)<>repeat('A',384);
$$;
revoke all on function ro_guard.legacy_guild_pixels(text) from public,anon,authenticated;

-- The existing action checks this function on both create and replacement.
-- Require canonical Base64 and one bounded VP8L chunk only. No user-supplied
-- MIME, SVG, animation, external URL or metadata chunks.
create or replace function ro_guard.valid_guild_pixels(p text) returns boolean
language plpgsql immutable strict set search_path='' as $$
declare
  data text;
  buf bytea;
  n int;
  chunk_size bigint;
begin
  if octet_length(p) not between 49 and 27313 or left(p,5)<>'webp:' then return false; end if;
  data:=substr(p,6);
  if length(data)%4<>0 or data !~ '^[A-Za-z0-9+/]+={0,2}$' then return false; end if;
  buf:=decode(data,'base64');
  n:=octet_length(buf);
  if n not between 32 and 20480 or n%2<>0 or replace(encode(buf,'base64'),chr(10),'')<>data then return false; end if;
  if substr(buf,1,4)<>decode('52494646','hex') or
     substr(buf,9,8)<>decode('574542505650384c','hex') or
     get_byte(buf,4)+256*get_byte(buf,5)<>n-8 or get_byte(buf,6)<>0 or get_byte(buf,7)<>0 then
    return false;
  end if;
  chunk_size:=get_byte(buf,16)+256*get_byte(buf,17)+65536*get_byte(buf,18)+16777216::bigint*get_byte(buf,19);
  -- Signature 0x2f, 14-bit width-1, 14-bit height-1, optional alpha, version 0.
  return 20+chunk_size+chunk_size%2=n and (chunk_size%2=0 or get_byte(buf,n-1)=0)
     and substr(buf,21,4)=decode('2f3fc00f','hex') and get_byte(buf,24) in (0,16);
exception when invalid_parameter_value then return false;
end;
$$;
revoke all on function ro_guard.valid_guild_pixels(text) from public,anon,authenticated;

alter table ro_guard.guilds drop constraint guilds_pixels_check,
  add constraint guilds_pixels_check check (ro_guard.valid_guild_pixels(pixels) or ro_guard.legacy_guild_pixels(pixels));
alter table ro_guard.guild_emblem_submissions drop constraint guild_emblem_submissions_pixels_check,
  add constraint guild_emblem_submissions_pixels_check check (ro_guard.valid_guild_pixels(pixels) or ro_guard.legacy_guild_pixels(pixels));
commit;
