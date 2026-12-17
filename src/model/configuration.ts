export type TypeConfiguration = "AUTHORITY" | "REGION" | "RATE" | "SK";

export interface SKConfiguration {
  headName: string;
  headNip: string;
  considering: string[];
  budgetReference: string;
}

export interface Limits {
  enumeration: string;
  supervision: string;
  processing: string;
}

export type Configuration<T> = {
  name: TypeConfiguration;
  value: T;
};
