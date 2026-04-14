const APP_ID = process.env.FEISHU_APP_ID;
const APP_SECRET = process.env.FEISHU_APP_SECRET;
const APP_TOKEN = process.env.FEISHU_APP_TOKEN;
const TABLE_ID = process.env.FEISHU_TABLE_ID;

async function getTenantToken() {
  const res = await fetch("https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ app_id: APP_ID, app_secret: APP_SECRET }),
  });
  const data = await res.json();
  if (data.code !== 0) throw new Error("获取token失败: " + data.msg);
  return data.tenant_access_token;
}

async function getRecords(token) {
  const url = `https://open.feishu.cn/open-apis/bitable/v1/apps/${APP_TOKEN}/tables/${TABLE_ID}/records?page_size=500`;
  const res = await fetch(url, { headers: { Authorization: "Bearer " + token } });
  const data = await res.json();
  if (data.code !== 0) throw new Error("读取记录失败: " + data.msg);
  return data.data.items || [];
}

async function createRecord(token, fields) {
  const url = `https://open.feishu.cn/open-apis/bitable/v1/apps/${APP_TOKEN}/tables/${TABLE_ID}/records`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  const data = await res.json();
  if (data.code !== 0) throw new Error("创建记录失败: " + data.msg);
  return data.data.record;
}

async function updateRecord(token, recordId, fields) {
  const url = `https://open.feishu.cn/open-apis/bitable/v1/apps/${APP_TOKEN}/tables/${TABLE_ID}/records/${recordId}`;
  const res = await fetch(url, {
    method: "PUT",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  const data = await res.json();
  if (data.code !== 0) throw new Error("更新记录失败: " + data.msg);
  return data.data.record;
}

async function deleteRecord(token, recordId) {
  const url = `https://open.feishu.cn/open-apis/bitable/v1/apps/${APP_TOKEN}/tables/${TABLE_ID}/records/${recordId}`;
  const res = await fetch(url, {
    method: "DELETE",
    headers: { Authorization: "Bearer " + token },
  });
  const data = await res.json();
  if (data.code !== 0) throw new Error("删除记录失败: " + data.msg);
  return true;
}

async function batchCreateRecords(token, records) {
  const url = `https://open.feishu.cn/open-apis/bitable/v1/apps/${APP_TOKEN}/tables/${TABLE_ID}/records/batch_create`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ records: records.map(f => ({ fields: f })) }),
  });
  const data = await res.json();
  if (data.code !== 0) throw new Error("批量创建失败: " + data.msg);
  return data.data.records;
}

function parseStatus(s) {
  if (!s) return "";
  if (typeof s === "string") return s.trim();
  if (Array.isArray(s)) return s.map(x => (typeof x === "object" ? x.text || x.value || "" : x)).join("").trim();
  if (typeof s === "object" && s.text) return s.text.trim();
  return String(s).trim();
}

// Vercel handler
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  try {
    const token = await getTenantToken();
    const body = req.body || {};
    const action = body.action || (req.method === "GET" ? "list" : "");

    if (action === "list" || req.method === "GET") {
      const items = await getRecords(token);
      const records = items.map(item => ({
        recordId: item.record_id,
        id: String(item.fields["学员编号"] || "").trim().toUpperCase(),
        name: String(item.fields["姓名"] || "").trim(),
        status: parseStatus(item.fields["续报状态"]),
        next: String(item.fields["后续操作"] || "").trim(),
      }));
      return res.status(200).json({ ok: true, records });
    }

    if (action === "create") {
      const record = await createRecord(token, {
        "学员编号": body.id,
        "姓名": body.name,
        "续报状态": body.status,
        "后续操作": body.next,
      });
      return res.status(200).json({ ok: true, recordId: record.record_id });
    }

    if (action === "update") {
      await updateRecord(token, body.recordId, {
        "学员编号": body.id,
        "姓名": body.name,
        "续报状态": body.status,
        "后续操作": body.next,
      });
      return res.status(200).json({ ok: true });
    }

    if (action === "delete") {
      await deleteRecord(token, body.recordId);
      return res.status(200).json({ ok: true });
    }

    if (action === "batch_create") {
      const records = body.records.map(r => ({
        "学员编号": r.id,
        "姓名": r.name,
        "续报状态": r.status,
        "后续操作": r.next,
      }));
      await batchCreateRecords(token, records);
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ ok: false, error: "未知操作" });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
}
