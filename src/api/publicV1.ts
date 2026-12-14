import { Hono } from "hono";
import { publicContract } from "@/route/contract";
import { publicActivity } from "@/route/activity";
import { publicPartner } from "@/route/partner";

const app = new Hono();

app.route("/contracts", publicContract);
app.route("/activities", publicActivity);
app.route("/partners", publicPartner);

export default app;
