import {lookup, reverse} from 'node:dns/promises';
import {connect as connectSocket, isIP, BlockList} from 'node:net';
import {createPool,type Pool,type PoolConnection,type ResultSetHeader,type RowDataPacket} from 'mysql2/promise';
import {schema} from './schema';
import {BookError} from '../domain/books';

type Argument=string|number|null|Buffer;
type Executor=Pool|PoolConnection;
let ready:Promise<Pool>|undefined;
// The TCP destination stays pinned to DB_HOST even when the certificate
// identifies an internal DNS service rather than its address.
async function databaseEndpoint(host: string, port: number) {
  const domain = process.env.PRESSZILA_DB_TLS_DOMAIN?.trim().toLowerCase().replace(/\.$/, '');
  const family = isIP(host);
  if (!domain || !family) return {host};

  const addressType = family === 6 ? 'ipv6' : 'ipv4';
  const endpoint = new BlockList();
  endpoint.addAddress(host, addressType);
  async function resolvesToEndpoint(name: string) {
    const addresses = await lookup(name, {family, all: true}).catch(() => []);
    return addresses.some(record => endpoint.check(record.address, addressType));
  }

  let name = domain;
  if (!await resolvesToEndpoint(name)) {
    const aliases = await reverse(host).catch(() => []);
    let verified = '';
    for (const alias of aliases) {
      const candidate = alias.toLowerCase().replace(/\.$/, '');
      if (candidate.endsWith('.' + domain) && await resolvesToEndpoint(candidate)) {
        verified = candidate;
        break;
      }
    }
    if (!verified) {
      throw Object.assign(new Error('Private DNS did not confirm a database TLS name.'), {
        code: 'DB_TLS_NAME_UNCONFIRMED',
      });
    }
    name = verified;
  }
  return {host: name, stream: () => connectSocket({host, port, keepAlive: true, noDelay: true})};
}

async function connect(){
  const {DB_HOST:host,DB_PORT:port,DB_NAME:database,DB_USER:user,DB_PASSWORD:password}=process.env;
  if(!host||!port||!database||!user||!password)
    throw new BookError('Enable the managed MySQL database for this GoDaddy app before opening the books.',503);
  const endpoint = await databaseEndpoint(host, Number(port));
  const pool=createPool({...endpoint,port:Number(port),database,user,password,charset:'utf8mb4',connectionLimit:5,
    ssl: {
      rejectUnauthorized: true,
      verifyIdentity: true,
      ca: process.env.DB_SSL_CA?.replace(/\\n/g, '\n'),
    },
    flags:['-FOUND_ROWS'],connectTimeout:8000,waitForConnections:true,queueLimit:48});
  try { for(const sql of schema) await pool.query(sql); return pool; }
  catch(error){ await pool.end(); throw error; }
}
function pool(){return ready??=connect().catch(error=>{ready=undefined;throw error;});}
export class Statement {
  constructor(private sql:string,private args:Argument[]=[]){}
  bind(...args:Argument[]){return new Statement(this.sql,args);}
  async all<T>(){const [rows]=await (await pool()).execute<RowDataPacket[]>(this.sql,this.args);return {success:true,results:rows as T[]};}
  async first<T>(){return (await this.all<T>()).results[0]??null;}
  async run(executor?:Executor){
    const [result]=await (executor??await pool()).execute<ResultSetHeader>(this.sql,this.args);
    return {meta:{changes:result.affectedRows}};
  }
  async runIfUnique(executor?:Executor){
    try{return await this.run(executor);}catch(error){
      if((error as {code?:string}).code==='ER_DUP_ENTRY')return {meta:{changes:0}};
      throw error;
    }
  }
}
export const databaseConnection={
  prepare(sql:string){return new Statement(sql);},
  async batch(statements:Statement[],ignoreDuplicateFirst=false){
    const connection=await (await pool()).getConnection();
    try{await connection.beginTransaction();const results=[];
      for(const [i,s] of statements.entries()) results.push(i===0&&ignoreDuplicateFirst?await s.runIfUnique(connection):await s.run(connection));
      await connection.commit();return results;
    }catch(error){await connection.rollback();throw error;}finally{connection.release();}
  }
};
export type SqlDatabase=typeof databaseConnection;
export const privateFiles={
  async put(key:string,bytes:ArrayBuffer|string,_metadata?:{httpMetadata:{contentType:string}}){
    const value=typeof bytes==='string'?Buffer.from(bytes):Buffer.from(new Uint8Array(bytes));
    // Object keys contain a content digest and belong to one workspace.
    await databaseConnection.prepare('INSERT INTO private_files(object_key,contents) VALUES(?,?)').bind(key,value).runIfUnique();
  },
  async get(key:string){
    const record=await databaseConnection.prepare('SELECT contents FROM private_files WHERE object_key=?').bind(key).first<{contents:Buffer}>();
    return record?{body:new Uint8Array(record.contents),size:record.contents.length,text:async()=>record.contents.toString('utf8')}:null;
  }
};
