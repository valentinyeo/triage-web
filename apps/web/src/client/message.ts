import { Schema } from "effect";

export const Message = Schema.TaggedUnion({
  NoOp: {},
});

export type AppMessage = typeof Message.Type;
