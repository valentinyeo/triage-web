import { Schema } from "effect";

export const Model = Schema.Struct({
  heading: Schema.String,
});

export type AppModel = typeof Model.Type;
