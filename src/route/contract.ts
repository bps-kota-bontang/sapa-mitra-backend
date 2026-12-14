import { downloadTemplate, toArrayBuffer } from "@/common/utils";
import {
  UpdateContractActivityPayload,
  UpdateContractPayload,
} from "@/model/contract";
import { JWT } from "@/model/jwt";
import {
  cancelContractActivity,
  deletContract,
  deleteContractActivity,
  downloadContracts,
  getContract,
  getContractActivity,
  getContractActivityCost,
  getContractActivityAccount,
  getContractActivityVolume,
  getContractActivityDetail,
  getContractStatistics,
  getContracts,
  printContract,
  printContracts,
  storeContract,
  storeContractByActivity,
  updateContract,
  updateContractActivity,
  updateContractActivityCost,
  verifyContractActivity,
  updateContractActivityRecap,
  downloadContractActivityRecap,
  getContractPartners,
  getPartnerHonorByNik,
} from "@/service/contract";
import { Hono } from "hono";

const contract = new Hono();
const publicContract = new Hono();

contract.post("/:id/print", async (c) => {
  const claims = c.get("jwtPayload") as JWT;
  const id = c.req.param("id");

  const result = await printContract(id, claims);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );

  // if (result.code != 200) {
  //   return c.json(
  //     {
  //       data: result.data,
  //       message: result.message,
  //     },
  //     result.code
  //   );
  // }

  // c.res.headers.set("Content-Type", "application/pdf");
  // c.res.headers.set(
  //   "Content-Disposition",
  //   `attachment; filename="${result.data.fileName}.pdf"`
  // );

  // return c.body(toArrayBuffer(result.data.file));
});

contract.post("/partner/template", async (c) => {
  const result = await downloadTemplate("src/template/partner-in-contract.csv");

  c.res.headers.set("Content-Type", "text/csv");
  c.res.headers.set(
    "Content-Disposition",
    `attachment; filename=Template Partner in Contract.csv`,
  );

  return c.body(toArrayBuffer(result));
});

contract.post("/cost/template", async (c) => {
  const result = await downloadTemplate(
    "src/template/partner-cost-in-contract.csv",
  );

  c.res.headers.set("Content-Type", "text/csv");
  c.res.headers.set(
    "Content-Disposition",
    `attachment; filename=Template Partner Cost in Contract.csv`,
  );

  return c.body(toArrayBuffer(result));
});

contract.put("/activity/cost", async (c) => {
  const claims = c.get("jwtPayload") as JWT;
  const payload = await c.req.json();

  const result = await updateContractActivityCost(payload, claims);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

contract.post("/download", async (c) => {
  const payload = await c.req.json<string[]>();
  const result = await downloadContracts(payload);

  if (result.code != 200) {
    return c.json(
      {
        data: result.data,
        message: result.message,
      },
      result.code,
    );
  }

  c.res.headers.set("Content-Type", "text/csv");
  c.res.headers.set(
    "Content-Disposition",
    `attachment; filename=Master Data Contract.csv`,
  );

  return c.body(toArrayBuffer(result.data));
});

contract.post("/print", async (c) => {
  const claims = c.get("jwtPayload") as JWT;
  const payload = await c.req.json<string[]>();

  const result = await printContracts(payload, claims);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );

  // if (result.code != 200) {
  //   return c.json(
  //     {
  //       data: result.data,
  //       message: result.message,
  //     },
  //     result.code
  //   );
  // }

  // c.res.headers.set("Content-Type", "application/pdf");
  // c.res.headers.set(
  //   "Content-Disposition",
  //   `attachment; filename=SPK ${new Date().valueOf()}.pdf`
  // );

  // return c.body(toArrayBuffer(result.data));
});

contract.get("/activity/detail", async (c) => {
  const result = await getContractActivityDetail(
    c.req.query("period"),
    c.req.query("activityId"),
  );

  return c.json({ data: result.data, message: result.message }, result.code);
});

contract.get("/statistics", async (c) => {
  const year = c.req.query("year");
  const result = await getContractStatistics(year);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

contract.get("/", async (c) => {
  const claims = c.get("jwtPayload") as JWT;
  const period = c.req.query("period");
  const status = c.req.query("status");

  const result = await getContracts(period, status, claims);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

contract.get("/:id", async (c) => {
  const id = c.req.param("id");

  const result = await getContract(id);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

contract.post("/", async (c) => {
  const claims = c.get("jwtPayload") as JWT;
  const by = c.req.query("by");
  const payload = await c.req.json();

  let result;
  if (by == "activity") {
    result = await storeContractByActivity(payload, claims);
  } else {
    result = await storeContract(payload, claims);
  }

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

contract.put("/:id", async (c) => {
  const claims = c.get("jwtPayload") as JWT;
  const id = c.req.param("id");
  const payload = await c.req.json<UpdateContractPayload>();
  const result = await updateContract(id, payload, claims);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

contract.delete("/:id", async (c) => {
  const id = c.req.param("id");

  const result = await deletContract(id);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

contract.get("/:id/activity/:activityId", async (c) => {
  const claims = c.get("jwtPayload") as JWT;
  const id = c.req.param("id");
  const activityId = c.req.param("activityId");

  const result = await getContractActivity(id, activityId, claims);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

contract.put("/:id/activity/:activityId", async (c) => {
  const claims = c.get("jwtPayload") as JWT;
  const id = c.req.param("id");
  const payload = await c.req.json<UpdateContractActivityPayload>();
  const activityId = c.req.param("activityId");

  const result = await updateContractActivity(id, activityId, payload, claims);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

contract.delete("/:id/activity/:activityId", async (c) => {
  const claims = c.get("jwtPayload") as JWT;
  const id = c.req.param("id");
  const activityId = c.req.param("activityId");

  const result = await deleteContractActivity(id, activityId, claims);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

contract.get("/:id/activity/:activityId/verify", async (c) => {
  const claims = c.get("jwtPayload") as JWT;
  const id = c.req.param("id");
  const activityId = c.req.param("activityId");

  const result = await verifyContractActivity(id, activityId, claims);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

contract.get("/:id/activity/:activityId/cancel", async (c) => {
  const claims = c.get("jwtPayload") as JWT;
  const id = c.req.param("id");
  const activityId = c.req.param("activityId");

  const result = await cancelContractActivity(id, activityId, claims);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

contract.get("/activity/volume", async (c) => {
  const outputId = c.req.query("outputId");
  const period = c.req.query("period");

  const result = await getContractActivityVolume(period, outputId);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

contract.get("/activity/cost", async (c) => {
  const activityId = c.req.query("activityId");
  const period = c.req.query("period");

  const result = await getContractActivityCost(period, activityId);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

contract.get("/activity/account", async (c) => {
  const activityId = c.req.query("activityId");
  const period = c.req.query("period");

  const result = await getContractActivityAccount(period, activityId);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

contract.post("/activity/recap", async (c) => {
  const claims = c.get("jwtPayload") as JWT;
  const payload = await c.req.json();

  const result = await downloadContractActivityRecap(payload, claims);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );

  if (result.code != 200) {
    return c.json(
      {
        data: result.data,
        message: result.message,
      },
      result.code,
    );
  }

  // c.res.headers.set("Content-Type", "application/pdf");
  // c.res.headers.set(
  //   "Content-Disposition",
  //   `attachment; filename="${result.data.fileName}.pdf"`
  // );

  // return c.body(toArrayBuffer(result.data.file));
});

contract.put("/activity/recap", async (c) => {
  const claims = c.get("jwtPayload") as JWT;
  const payload = await c.req.json();

  const result = await updateContractActivityRecap(payload, claims);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

publicContract.get("/partners", async (c) => {
  const activityIds = c.req.queries("activity_ids");

  if (!activityIds || activityIds.length === 0) {
    return c.json(
      {
        data: null,
        message: "Please provide activity_ids query parameter",
      },
      400,
    );
  }

  const result = await getContractPartners(activityIds);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

publicContract.get("/honor", async (c) => {
  const nik = c.req.query("nik")?.trim();
  const period = c.req.query("period")?.trim();

  if (!nik || nik.length !== 16) {
    return c.json(
      {
        data: null,
        message: "Please provide a valid 16-character nik query parameter",
      },
      400,
    );
  }

  if (period && !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
    return c.json(
      {
        data: null,
        message: "Please provide period in YYYY-MM format",
      },
      400,
    );
  }

  const result = await getPartnerHonorByNik(nik, period);

  return c.json(
    {
      data: result.data,
      message: result.message,
    },
    result.code,
  );
});

export { contract, publicContract };
