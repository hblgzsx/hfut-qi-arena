import {PGlite} from '@electric-sql/pglite';
import type {Database,Queryable} from './database.ts';
import {readFile} from 'node:fs/promises';
export async function testDatabase():Promise<Database>{
 const pg=new PGlite();await pg.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
 const wrap=(client:any):Queryable=>({query:async(sql,args=[])=>client.query(sql,args.map((v:any)=>v!==null&&typeof v==='object'?JSON.stringify(v):v))});
 return {...wrap(pg),transaction:fn=>pg.transaction(tx=>fn(wrap(tx))),close:()=>pg.close()};
}
