import { isValidStructure, region } from "@/common/utils";
import { Configuration, SKConfiguration } from "@/model/configuration";
import { JWT } from "@/model/jwt";
import { Result } from "@/model/result";
import ConfigurationSchema from "@/schema/configuration";

const normalizeConfigurationValue = (
  name: string,
  rawValue: unknown
): unknown | null => {
  if (name === "AUTHORITY") {
    return isValidStructure(rawValue, ["name", "nip", "address"])
      ? {
          name: (rawValue as any).name,
          nip: (rawValue as any).nip,
          address: (rawValue as any).address,
        }
      : null;
  }
  if (name === "REGION") return typeof rawValue === "string" ? rawValue : null;
  if (name === "RATE") {
    return isValidStructure(rawValue, ["enumeration", "supervision", "processing"])
      ? {
          enumeration: (rawValue as any).enumeration,
          supervision: (rawValue as any).supervision,
          processing: (rawValue as any).processing,
        }
      : null;
  }
  if (name === "SK") {
    const value = rawValue as Partial<SKConfiguration> | null;
    if (
      !value ||
      typeof value.headName !== "string" ||
      typeof value.headNip !== "string" ||
      !Array.isArray(value.considering) ||
      !value.considering.every((item) => typeof item === "string") ||
      typeof value.budgetReference !== "string"
    ) return null;

    return {
      headName: value.headName.trim(),
      headNip: value.headNip.trim(),
      considering: value.considering.map((item) => item.trim()).filter(Boolean),
      budgetReference: value.budgetReference.trim(),
    };
  }
  return null;
};

export const getConfigurations = async (): Promise<
  Result<Configuration<any>[]>
> => {
  const configurations = await ConfigurationSchema.find();

  return {
    data: configurations,
    message: "Successfully retrieved configurations",
    code: 200,
  };
};

export const getConfiguration = async (
  name: string
): Promise<Result<Configuration<any>>> => {
  const configuration = await ConfigurationSchema.findOne({ name: name });
  const storedValue = configuration?.value;
  const data = name === "SK"
    ? {
        ...(configuration?.toObject() ?? { name: "SK" }),
        value: {
          ...(storedValue && typeof storedValue === "object" && !Array.isArray(storedValue)
            ? storedValue
            : {}),
          appRegion: region,
        },
      }
    : configuration;

  return {
    data,
    message: "Successfully retrieved configuration",
    code: 200,
  };
};

export const storeConfiguration = async (
  payload: Configuration<any>,
  claims: JWT
): Promise<Result<Configuration<any>>> => {
  if (claims.team != "TU") {
    return {
      data: null,
      message: "Configuration can only be updated by the TU team",
      code: 400,
    };
  }

  const value = normalizeConfigurationValue(payload.name, payload.value);

  if (!value) {
    return {
      data: null,
      message: "Invalid payload",
      code: 400,
    };
  }

  const configuration = await ConfigurationSchema.create({
    name: payload.name,
    value: value,
  });

  return {
    data: configuration,
    message: "Successfully created configuration",
    code: 201,
  };
};

export const updateConfiguration = async (
  name: string,
  payload: Configuration<any>,
  claims: JWT
): Promise<Result<Configuration<any>>> => {
  if (claims.team != "TU") {
    return {
      data: null,
      message: "Configuration can only be updated by the TU team",
      code: 400,
    };
  }

  const value = normalizeConfigurationValue(name, payload.value);

  if (!value) {
    return {
      data: null,
      message: "Invalid payload",
      code: 400,
    };
  }

  const configuration = await ConfigurationSchema.findOneAndUpdate(
    { name: name },
    { value: value },
    {
      new: true,
      runValidators: true,
      upsert: true,
    }
  );

  return {
    data: configuration,
    message: "Successfully updated configuration",
    code: 200,
  };
};

export const deleteConfiguration = async (
  name: string,
  claims: JWT
): Promise<Result<any>> => {
  if (claims.team != "TU") {
    return {
      data: null,
      message: "Configuration can only be updated by the TU team",
      code: 400,
    };
  }

  await ConfigurationSchema.findOneAndDelete({ name: name });

  return {
    data: null,
    message: "Successfully deleted configuration",
    code: 200,
  };
};
