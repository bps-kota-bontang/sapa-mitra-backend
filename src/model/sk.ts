import { Team } from "@/model/user";

export type SKPosition = "ENUMERATION" | "SUPERVISION" | "PROCESSING";
export type SKStaffSource = "PARTNER" | "MANUAL";

export type SKActivityHonorRate = {
  activityId: string;
  activityName: string;
  activityCode: string;
  unit: string;
  position: SKPosition;
  honorRate: number;
};

export type SKHonorRate = SKActivityHonorRate | {
  position: SKPosition;
  unit: string;
  honorRate?: number;
};

export type SKStaff = {
  source: SKStaffSource;
  partnerNik?: string;
  honorRates: SKHonorRate[];
  name: string;
  title: string;
};

export type SK = {
  number: string;
  date: Date;
  mainActivityId: string;
  mainActivityName: string;
  year: number;
  team: Team[];
  staff: SKStaff[];
  createdBy: string;
};
