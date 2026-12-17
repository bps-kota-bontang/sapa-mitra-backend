import { JWT } from "@/model/jwt";
import { MainActivity } from "@/model/mainActivity";
import { Hono } from "hono";
import { downloadMainActivities, deleteMainActivity, getMainActivities, getMainActivity, storeMainActivity, updateMainActivity, uploadMainActivities } from "@/service/mainActivity";
import { downloadTemplate, toArrayBuffer } from "@/common/utils";

const app = new Hono();

app.get("/", async (c) => {
  const result = await getMainActivities(c.get("jwtPayload") as JWT, c.req.query("year"), c.req.query("active") === "true", c.req.query("team"));
  return c.json({ data: result.data, message: result.message }, result.code);
});

app.get("/download", async (c) => {
  const result = await downloadMainActivities(c.get("jwtPayload") as JWT);
  if (result.code !== 200 || !result.data) {
    return c.json({ data: result.data, message: result.message }, result.code);
  }
  c.res.headers.set("Content-Type", "text/csv; charset=utf-8");
  c.res.headers.set("Content-Disposition", 'attachment; filename="Master Kegiatan Utama.csv"');
  return c.body(toArrayBuffer(result.data));
});

app.post("/template", async (c) => {
  const claims = c.get("jwtPayload") as JWT;
  if (!claims.team) return c.json({ data: null, message: "User tidak memiliki tim untuk mengelola Kegiatan Utama" }, 403);
  const result = await downloadTemplate("src/template/main-activity.csv");
  c.res.headers.set("Content-Type", "text/csv; charset=utf-8");
  c.res.headers.set("Content-Disposition", 'attachment; filename="Template Kegiatan Utama.csv"');
  return c.body(toArrayBuffer(result));
});

app.post("/upload", async (c) => {
  const body = await c.req.parseBody();
  const uploadedFile = body["file"];
  const file = uploadedFile instanceof File ? uploadedFile : undefined;
  const result = await uploadMainActivities(file, c.get("jwtPayload") as JWT);
  return c.json({ data: result.data, message: result.message }, result.code);
});

app.get("/:id", async (c) => {
  const result = await getMainActivity(c.req.param("id"), c.get("jwtPayload") as JWT);
  return c.json({ data: result.data, message: result.message }, result.code);
});

app.post("/", async (c) => {
  const result = await storeMainActivity(await c.req.json<MainActivity>(), c.get("jwtPayload") as JWT);
  return c.json({ data: result.data, message: result.message }, result.code);
});

app.put("/:id", async (c) => {
  const result = await updateMainActivity(c.req.param("id"), await c.req.json<Partial<MainActivity>>(), c.get("jwtPayload") as JWT);
  return c.json({ data: result.data, message: result.message }, result.code);
});

app.delete("/:id", async (c) => {
  const result = await deleteMainActivity(c.req.param("id"), c.get("jwtPayload") as JWT);
  return c.json({ data: result.data, message: result.message }, result.code);
});

export default app;