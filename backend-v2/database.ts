import {Pool} from 'pg';
export interface Queryable {query(sql:string,args?:any[]):Promise<{rows:any[];rowCount?:number|null}>}
export interface Database extends Queryable{transaction<T>(fn:(db:Queryable)=>Promise<T>):Promise<T>;close():Promise<void>}
export function postgres(connectionString:string):Database{
 const pool=new Pool({connectionString,max:20,connectionTimeoutMillis:3000,idleTimeoutMillis:30000,application_name:'qi-arena-v2'});
 return {query:(sql,args)=>pool.query(sql,args),async transaction(fn){const client=await pool.connect();try{await client.query('begin');await client.query("set local lock_timeout='5s'");await client.query("set local statement_timeout='8s'");const value=await fn(client);await client.query('commit');return value;}catch(e){await client.query('rollback');throw e;}finally{client.release();}},close:()=>pool.end()};
}
