import { convertToCsv, isProduction } from "@/common/utils";
import { JWT } from "@/model/jwt";
import { Partner } from "@/model/partner";
import { Result } from "@/model/result";
import PartnerSchema from "@/schema/partner";
import ContractSchema from "@/schema/contract";
import { parse } from "csv-parse/sync";

export const getPartners = async (
  year: string = ""
): Promise<Result<Partner[]>> => {
  let queries: any = {};

  if (year) queries.year = year;

  const partners = await PartnerSchema.find(queries).sort({ year: -1, _id: 1 });

  const transformedPartners = partners.map((partner, index) => {
    return {
      ...partner.toObject(),
      index: index + 1,
    };
  });

  return {
    data: transformedPartners,
    message: "Successfully retrieved partners",
    code: 200,
  };
};

export const getPublicPartners = async (
  year: string = "",
): Promise<Result<Pick<Partner, "name" | "nik" | "email" | "year">[]>> => {
  const queries: any = {};

  if (year) queries.year = year;

  const partners = await PartnerSchema.find(queries)
    .select(["name", "nik", "email", "year", "-_id"])
    .sort({ year: -1, _id: 1 });

  return {
    data: partners.map(({ name, nik, email, year }) => ({
      name,
      nik,
      email: email ?? null,
      year,
    })),
    message: "Successfully retrieved partners",
    code: 200,
  };
};

export const getPartner = async (id: string): Promise<Result<Partner>> => {
  const partner = await PartnerSchema.findById(id);

  return {
    data: partner,
    message: "Successfully retrieved partner",
    code: 200,
  };
};

export const storePartner = async (
  payload: Partner,
  claims: JWT
): Promise<Result<Partner>> => {
  if (!(claims.team == "IPDS" || claims.team == "TU") && isProduction) {
    return {
      data: null,
      message: "Only IPDS can create an partner",
      code: 401,
    };
  }

  const partner = await PartnerSchema.create(payload);

  return {
    data: partner,
    message: "Successfully created partner",
    code: 201,
  };
};

export const downloadPartner = async (year: number): Promise<Result<any>> => {
  const partners = await PartnerSchema.find({
    year: year,
  }).select([
    "name",
    "nik",
    "address",
    "phoneNumber",
    "email",
    "accountNumber",
    "year",
  ]);

  const file = convertToCsv(partners);

  return {
    data: file,
    message: "Successfully downloaded partner",
    code: 200,
  };
};

export const uploadPartner = async (
  file: File,
  claims: JWT
): Promise<Result<any>> => {
  if (!(claims.team == "IPDS" || claims.team == "TU") && isProduction) {
    return {
      data: null,
      message: "Only IPDS can update an partner",
      code: 401,
    };
  }

  if (!file) {
    return {
      data: null,
      message: "No file uploaded",
      code: 400,
    };
  }

  if (file.type != "text/csv") {
    return {
      data: null,
      message: "Only accepts csv file",
      code: 400,
    };
  }

  const fileContent = await file.text();

  const data = parse(fileContent, {
    columns: true,
    delimiter: ";",
    skip_empty_lines: true,
  });

  console.log(`Total records to process: ${data.length}`);

  const ops = data.map((item: any) => {
    const partner = { ...item };
    if (Object.prototype.hasOwnProperty.call(item, "phoneNumber")) {
      partner.phoneNumber = String(item.phoneNumber ?? "").trim() || null;
    }
    if (Object.prototype.hasOwnProperty.call(item, "email")) {
      partner.email = String(item.email ?? "").trim() || null;
    }

    if (partner._id) {
      return {
        updateOne: {
          filter: { _id: partner._id },
          update: { $set: partner },
        },
      };
    } else {
      return {
        insertOne: { document: partner },
      };
    }
  });

  // Execute all in bulk
  console.log("Running bulkWrite...");
  const result = await PartnerSchema.bulkWrite(ops);

  console.log("✅ BulkWrite finished!");
  console.log("Summary:");
  console.log({
    insertedCount: result.insertedCount,
    matchedCount: result.matchedCount,
    modifiedCount: result.modifiedCount,
    upsertedCount: result.upsertedCount,
  });

  // Friendly message
  console.log(`
✅ Inserted: ${result.insertedCount}
🔄 Updated: ${result.modifiedCount}
⚠️ No changes (same data or _id not found): ${
    data.length - (result.insertedCount + result.modifiedCount)
  }
`);

  // Optional: check for errors
  if (result.hasWriteErrors() && result.getWriteErrors().length > 0) {
    console.error("❌ Write errors:", result.getWriteErrors());
  }

  return {
    data: null,
    message: "Successfully added partners",
    code: 201,
  };
};

export const updatePartner = async (
  id: string,
  payload: Partner,
  claims: JWT
): Promise<Result<Partner>> => {
  if (!(claims.team == "IPDS" || claims.team == "TU") && isProduction) {
    return {
      data: null,
      message: "Only TU or IPDS can update a partner",
      code: 403,
    };
  }

  const updatePayload = { ...payload };
  if (payload.phoneNumber !== undefined) {
    updatePayload.phoneNumber = payload.phoneNumber?.trim() || null;
  }
  if (payload.email !== undefined) {
    updatePayload.email = payload.email?.trim() || null;
  }

  const partner = await PartnerSchema.findByIdAndUpdate(id, updatePayload, {
    new: true,
    runValidators: true,
  });

  if (!partner) {
    return {
      data: null,
      message: "Partner not found",
      code: 404,
    };
  }

  if (payload.phoneNumber !== undefined) {
    await ContractSchema.updateMany(
      { "partner._id": id },
      { $set: { "partner.phoneNumber": partner.phoneNumber ?? null } },
    );
  }

  return {
    data: partner,
    message: "Successfully updated partner",
    code: 200,
  };
};

export const deletePartners = async (
  ids: string[] = [],
  claims: JWT
): Promise<Result<any>> => {
  if (!(claims.team == "IPDS" || claims.team == "TU") && isProduction) {
    return {
      data: null,
      message: "Only IPDS & TU can delete an partner",
      code: 401,
    };
  }

  if (ids.length == 0) {
    return {
      data: null,
      message: "Please select partners",
      code: 400,
    };
  }

  await PartnerSchema.deleteMany({
    _id: { $in: ids },
  });

  return {
    data: null,
    message: "Successfully deleted partners",
    code: 200,
  };
};

export const deletePartner = async (
  id: string,
  claims: JWT
): Promise<Result<any>> => {
  if (!(claims.team == "IPDS" || claims.team == "TU") && isProduction) {
    return {
      data: null,
      message: "Only IPDS & TU can delete an partner",
      code: 401,
    };
  }

  await PartnerSchema.findByIdAndDelete(id);

  return {
    data: null,
    message: "Successfully deleted partner",
    code: 200,
  };
};
