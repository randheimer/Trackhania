import {Database} from "bun:sqlite";
import {mkdirSync} from "node:fs";
import {physicsVersion} from "./validation";
mkdirSync("data",{recursive:true});
const db=new Database("data/trackhania.sqlite",{create:true});
db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;");
db.exec("CREATE TABLE IF NOT EXISTS records (version TEXT NOT NULL, map INTEGER NOT NULL, player TEXT NOT NULL, name TEXT NOT NULL, ms INTEGER NOT NULL CHECK(ms>0), created INTEGER NOT NULL, proof BLOB NOT NULL, PRIMARY KEY(version,map,player)); CREATE INDEX IF NOT EXISTS rank_by_map ON records(version,map,ms,created);");
const put=db.query("INSERT INTO records(version,map,player,name,ms,created,proof) VALUES(?,?,?,?,?,?,?) ON CONFLICT(version,map,player) DO UPDATE SET name=excluded.name,ms=excluded.ms,created=excluded.created,proof=excluded.proof WHERE excluded.ms < records.ms");
const top=db.query("SELECT name,ms FROM records WHERE version=? AND map=? ORDER BY ms ASC,created ASC,player ASC LIMIT 50");
export function saveBest(map:number,player:string,name:string,ms:number,proof:Uint8Array){put.run(physicsVersion,map,player,name,ms,Date.now(),proof);}
export function leaderboard(map:number){return {version:physicsVersion,map,records:top.all(physicsVersion,map)};}
