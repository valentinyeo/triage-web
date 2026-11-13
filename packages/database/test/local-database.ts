import { Effect, FileSystem, Path } from "effect";
import initSqlJs from "sql.js";
import type { Database as SqlDatabase } from "sql.js";

import { databaseMigrationDirectory } from "../src/migrations.js";
import { DatabaseError } from "../src/model.js";

const localDatabaseError = (cause: unknown) =>
  new DatabaseError({ cause, operation: "record" });

export const migrateLocalDatabase = (
  database: SqlDatabase
): Effect.Effect<void, DatabaseError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* migrate() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const migrationRoot = databaseMigrationDirectory("d1");

    const directories = (yield* fileSystem
      .readDirectory(migrationRoot)
      .pipe(Effect.mapError(localDatabaseError))).toSorted();

    for (const directory of directories) {
      const migration = yield* fileSystem
        .readFileString(path.resolve(migrationRoot, directory, "migration.sql"))
        .pipe(Effect.mapError(localDatabaseError));

      yield* Effect.sync(() => {
        database.exec(migration);
      });
    }
  });

export const openLocalDatabase = Effect.gen(function* open() {
  const SQL = yield* Effect.tryPromise({
    catch: localDatabaseError,
    try: () => initSqlJs(),
  });

  const database = yield* Effect.acquireRelease(
    Effect.sync(() => new SQL.Database()),
    (connection) =>
      Effect.sync(() => {
        connection.close();
      })
  );

  yield* migrateLocalDatabase(database);

  return database;
});
