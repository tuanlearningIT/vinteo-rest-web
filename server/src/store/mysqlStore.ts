// MySQL store (same interface as fileStore). Requires optional dependency: mysql2.
import { randomUUID } from 'node:crypto';

export async function createMysqlStore({
  host,
  port = 3306,
  user,
  password,
  database,
}: {
  host: string;
  port?: number;
  user: string;
  password: string;
  database: string;
  auditLimit?: number;
}) {
  let mysql: any;
  try {
    mysql = await import('mysql2/promise');
  } catch {
    throw new Error('store.type = "mysql" cần gói mysql2: chạy "npm install mysql2" trong thư mục server');
  }
  const pool = mysql.createPool({ host, port, user, password, database, connectionLimit: 5, charset: 'utf8mb4', timezone: 'Z' });
  const q = async (sql: string, args: any[] = []): Promise<any> => (await pool.execute(sql, args))[0];

  const membersOf = async (ids: string[]) => {
    if (!ids.length) return [];
    return q(`SELECT group_id, mcu_id, number FROM group_members WHERE group_id IN (${ids.map(() => '?').join(',')})`, ids);
  };
  const rowToGroup = (r: any, members: any[]) => ({
    id: r.id,
    parentId: r.parent_id,
    name: r.name,
    auto: !!r.auto,
    sort: r.sort,
    members: members.filter((m) => m.group_id === r.id).map((m) => ({ mcu: m.mcu_id, number: m.number })),
  });
  const getGroup = async (id: string) => {
    const [r] = await q('SELECT * FROM conf_groups WHERE id = ?', [id]);
    return r ? rowToGroup(r, await membersOf([id])) : null;
  };
  const descendants = async (id: string) => {
    const rows = await q('SELECT id, parent_id FROM conf_groups');
    const out: string[] = [];
    const walk = (p: string) => rows.filter((g: any) => g.parent_id === p).forEach((g: any) => { out.push(g.id); walk(g.id); });
    walk(id);
    return out;
  };

  return {
    kind: 'mysql',
    async listGroups() {
      const rows = await q('SELECT * FROM conf_groups ORDER BY sort, name');
      const members = await membersOf(rows.map((r: any) => r.id));
      return rows.map((r: any) => rowToGroup(r, members));
    },
    async createGroup({ name, parentId = null, auto = false, id }: { name: string; parentId?: string | null; auto?: boolean; id?: string }) {
      const gid = id || randomUUID();
      const [{ n }] = await q('SELECT COUNT(*) AS n FROM conf_groups');
      await q('INSERT INTO conf_groups (id, parent_id, name, auto, sort) VALUES (?,?,?,?,?)', [gid, parentId, name, auto ? 1 : 0, n]);
      return getGroup(gid);
    },
    async updateGroup(id: string, patch: { name?: string; parentId?: string | null }) {
      if (patch.name !== undefined) await q('UPDATE conf_groups SET name = ? WHERE id = ?', [patch.name, id]);
      if (patch.parentId !== undefined) await q('UPDATE conf_groups SET parent_id = ? WHERE id = ?', [patch.parentId, id]);
      return getGroup(id);
    },
    async deleteGroup(id: string) {
      const ids = [id, ...(await descendants(id))];
      const ph = ids.map(() => '?').join(',');
      await q(`DELETE FROM group_members WHERE group_id IN (${ph})`, ids);
      const r = await q(`DELETE FROM conf_groups WHERE id IN (${ph})`, ids);
      return r.affectedRows;
    },
    async isDescendant(ancestorId: string, id: string) { return (await descendants(ancestorId)).includes(id); },
    async addMembers(id: string, members: Array<{ mcu: string; number: string }>) {
      for (const m of members) await q('INSERT IGNORE INTO group_members (group_id, mcu_id, number) VALUES (?,?,?)', [id, m.mcu, String(m.number)]);
      return getGroup(id);
    },
    async removeMember(id: string, mcu: string, number: string) {
      await q('DELETE FROM group_members WHERE group_id = ? AND mcu_id = ? AND number = ?', [id, mcu, String(number)]);
      return getGroup(id);
    },
    async replaceAutoGroups(rows: any[]) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute('DELETE gm FROM group_members gm JOIN conf_groups g ON g.id = gm.group_id WHERE g.auto = 1');
        await conn.execute('UPDATE conf_groups SET parent_id = NULL WHERE auto = 0 AND parent_id IN (SELECT id FROM (SELECT id FROM conf_groups WHERE auto = 1) t)');
        await conn.execute('DELETE FROM conf_groups WHERE auto = 1');
        let i = 0;
        for (const r of rows) {
          await conn.execute('INSERT INTO conf_groups (id, parent_id, name, auto, sort) VALUES (?,?,?,1,?)', [r.id, r.parentId, r.name, i++]);
          for (const m of r.members || []) await conn.execute('INSERT IGNORE INTO group_members (group_id, mcu_id, number) VALUES (?,?,?)', [r.id, m.mcu, m.number]);
        }
        await conn.commit();
      } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
      return rows.length;
    },
    async addAudit(entry: Record<string, any>) {
      const e: Record<string, any> = { id: randomUUID(), at: new Date().toISOString(), ...entry };
      await q('INSERT INTO audit_log (id, at, user, mcu_id, conf_id, action, detail, ok, error) VALUES (?,?,?,?,?,?,?,?,?)',
        [e.id, new Date(e.at), e.user ?? null, e.mcu ?? null, e.conf ?? null, e.action, JSON.stringify(e.detail ?? null), e.ok ? 1 : 0, e.error ?? null]);
      return e;
    },
    async listAudit(limit = 100) {
      const safeLimit = Math.min(1000, Math.max(1, Math.trunc(Number(limit) || 100)));
      const rows = await q(`SELECT * FROM audit_log ORDER BY at DESC LIMIT ${safeLimit}`);
      return rows.map((r: any) => {
        const dt = new Date(r.at);
        return {
          id: r.id,
          ts: dt.getTime(),
          at: dt.toISOString(),
          user: r.user,
          mcu: r.mcu_id,
          conf: r.conf_id,
          action: r.action,
          detail: safeJson(r.detail),
          ok: !!r.ok,
          error: r.error,
        };
      });
    },
    async close() { await pool.end(); },
  };
}

function safeJson(s: string) { try { return JSON.parse(s); } catch { return s; } }
