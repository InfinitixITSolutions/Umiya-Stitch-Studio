-- Failed logins, so repeated wrong passwords can be slowed down (the app allows 5 in 10 minutes per email).
create table public.login_attempts (
  id bigint generated always as identity primary key,
  email text not null,
  attempted_at timestamptz not null default now()
);

create index login_attempts_email_idx on public.login_attempts (email, attempted_at desc);
