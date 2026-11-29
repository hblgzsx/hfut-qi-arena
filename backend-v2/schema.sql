create table if not exists ops_accounts(id text primary key,email text not null unique,name text not null,role text not null check(role in ('superadmin','admin','referee')),password_hash text not null,disabled boolean not null default false,version integer not null default 1);
create table if not exists ops_events(id text primary key,base jsonb not null,settings jsonb not null,password_hash text not null,version bigint not null default 1,updated_at timestamptz not null default now());
create table if not exists ops_results(event_id text not null references ops_events(id),sport text not null,match_id text not null,body jsonb not null,primary key(event_id,sport,match_id));
create table if not exists ops_assignments(id text primary key,event_id text not null references ops_events(id),sport text not null,table_no integer not null,match_id text not null,status text not null,body jsonb not null);
create unique index if not exists ops_table_occupied on ops_assignments(event_id,sport,table_no) where status in ('called','playing');
create unique index if not exists ops_match_occupied on ops_assignments(event_id,sport,match_id) where status in ('called','playing');
create table if not exists ops_occupants(event_id text not null,student_id text not null,assignment_id text not null references ops_assignments(id),primary key(event_id,student_id));
create table if not exists ops_calls(id text primary key,event_id text not null references ops_events(id),body jsonb not null);
create table if not exists ops_audit(id text primary key,event_id text not null references ops_events(id),actor_id text not null,body jsonb not null,created_at timestamptz not null default now());
create index if not exists ops_audit_time on ops_audit(event_id,created_at desc);
create table if not exists ops_commands(event_id text not null,request_id text not null,actor_id text not null,input_hash text not null,response jsonb not null,created_at timestamptz not null default now(),primary key(event_id,request_id));
create table if not exists ops_audio(id text primary key,event_id text not null references ops_events(id),kind text not null,body jsonb not null,status text not null default 'pending' check(status in ('pending','playing','delivered','failed','expired')),owner text,token text,lease_until timestamptz,started_at timestamptz,ended_at timestamptz,error text,created_at timestamptz not null default now());
create index if not exists ops_audio_queue on ops_audio(event_id,status,created_at);
create table if not exists ops_channels(event_id text primary key references ops_events(id),owner text,token text,lease_until timestamptz,next_at timestamptz not null default now());
create table if not exists ops_backups(id text primary key,event_id text not null references ops_events(id),version bigint not null,body jsonb not null,created_at timestamptz not null default now());
create index if not exists ops_backup_time on ops_backups(event_id,created_at desc);

alter table ops_backups add column if not exists file_written_at timestamptz;
