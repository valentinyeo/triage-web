import { fileURLToPath } from "node:url";

export type DatabaseMigrationVendor = "d1";

export const databaseMigrationDirectory = (
  vendor: DatabaseMigrationVendor
): string =>
  fileURLToPath(new URL(`../migrations/${vendor}/`, import.meta.url));

export const databaseSchemaFile = (vendor: DatabaseMigrationVendor): string =>
  fileURLToPath(new URL(`../src/schema/${vendor}.ts`, import.meta.url));
