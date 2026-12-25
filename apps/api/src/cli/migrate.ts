import { migrateDatabase } from "../db/migrate.ts";
import { requireEnv } from "./env.ts";

await migrateDatabase(requireEnv("MIGRATION_DATABASE_URL"), requireEnv("DATABASE_URL"));
console.log("database is up to date");
