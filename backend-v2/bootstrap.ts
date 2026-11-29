import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {hash} from 'bcryptjs';
import {postgres} from './database.ts';
const email=process.env.ADMIN_EMAIL,password=process.env.ADMIN_PASSWORD;
if(!process.env.DATABASE_URL||!email||!password||password.length<12)throw new Error('设置 ADMIN_EMAIL 和至少12字符的 ADMIN_PASSWORD。不会修改已有账号。');
const db=postgres(process.env.DATABASE_URL??'');try{await db.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));await db.query("insert into ops_accounts(id,email,name,role,password_hash) values($1,$2,$3,'superadmin',$4) on conflict(email) do nothing",[randomUUID(),email.toLowerCase(),process.env.ADMIN_NAME??'超级管理员',await hash(password,12)]);console.log('初始化完成；已有账号未覆盖。');}finally{await db.close();}
