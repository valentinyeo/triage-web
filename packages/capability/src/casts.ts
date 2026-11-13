// oxlint-disable typescript/no-unnecessary-type-parameters -- every function here names the one boundary type its caller asks for, which is the whole point of this kernel.
import type { Effect } from "effect";
import type { Tool, Toolkit } from "effect/ai";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";

import type {
  AnyContract,
  Capability,
  FailureSchemaOf,
  PlainSchema,
} from "./contract.js";

export type AnyHandler<Requirements> = (
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- every projection decodes the input with the capability's own schema before its handler runs.
  input: unknown
) => Effect.Effect<unknown, unknown, Requirements>;

export function asFailureSchema<
  Failure extends PlainSchema,
  const NeedsApproval extends boolean,
  Source = unknown,
>(schema: Source): FailureSchemaOf<Failure, NeedsApproval> {
  // oxlint-disable-next-line anti-slop/no-type-assertion, typescript/no-unsafe-type-assertion -- the runtime branch selects exactly the schema members the literal NeedsApproval flag names.
  return schema as unknown as FailureSchemaOf<Failure, NeedsApproval>;
}

export function asCapability<
  ContractType extends AnyContract,
  Requirements,
  Source = unknown,
>(capability: Source): Capability<ContractType, Requirements> {
  // oxlint-disable-next-line anti-slop/no-type-assertion, typescript/no-unsafe-type-assertion -- the tagged record erases the literal contract type and its handler channels, which the caller's generics restore.
  return capability as unknown as Capability<ContractType, Requirements>;
}

export function asToolkit<
  Tools extends Record<string, Tool.Any>,
  Source = unknown,
>(toolkit: Source): Toolkit.Toolkit<Tools> {
  // oxlint-disable-next-line anti-slop/no-type-assertion, typescript/no-unsafe-type-assertion -- Toolkit.make is variadic over a runtime array, so the tool tuple type the caller names is not carried by the call.
  return toolkit as unknown as Toolkit.Toolkit<Tools>;
}

export function asHandlers<Handlers, Source = unknown>(
  handlers: Source
): Handlers {
  // oxlint-disable-next-line anti-slop/no-type-assertion, typescript/no-unsafe-type-assertion -- the handlers are built by a loop keyed on each contract name, which is the record type the caller names.
  return handlers as unknown as Handlers;
}

export function asHandler<Handler, Source = unknown>(handler: Source): Handler {
  // oxlint-disable-next-line anti-slop/no-type-assertion, typescript/no-unsafe-type-assertion -- a heterogeneous capability list erases each handler's success, failure and requirement channels, which the caller's generics restore.
  return handler as unknown as Handler;
}

export function asContractList<Contracts, Source = unknown>(
  contracts: Source
): Contracts {
  // oxlint-disable-next-line anti-slop/no-type-assertion, typescript/no-unsafe-type-assertion -- map preserves capability order, so the mapped contract tuple is exactly the caller's Contracts type.
  return contracts as unknown as Contracts;
}

export function asRpcGroup<Rpcs extends Rpc.Any, Source = unknown>(
  group: Source
): RpcGroup.RpcGroup<Rpcs> {
  // oxlint-disable-next-line anti-slop/no-type-assertion, typescript/no-unsafe-type-assertion -- RpcGroup.make is variadic over a runtime array holding one RPC per contract, which is the group type the caller names.
  return group as unknown as RpcGroup.RpcGroup<Rpcs>;
}

export function asHttpGroup<Group, Source = unknown>(group: Source): Group {
  // oxlint-disable-next-line anti-slop/no-type-assertion, typescript/no-unsafe-type-assertion -- every group here comes from the group builder, and the caller's Group type recomputes the same endpoints with the same hooks.
  return group as unknown as Group;
}

export function asHttpApi<Api, Source = unknown>(api: Source): Api {
  // oxlint-disable-next-line anti-slop/no-type-assertion, typescript/no-unsafe-type-assertion -- a prefix changes endpoint paths only, so the runtime API still holds the id, group, schemas and handler service the caller's Api type names.
  return api as unknown as Api;
}

export function asEndpointBuilder<Builder, Source = unknown>(
  builder: Source
): Builder {
  // oxlint-disable-next-line anti-slop/no-type-assertion, typescript/no-unsafe-type-assertion -- the endpoint builders reject a generic error schema only through a non-exported stream check, which a plain schema passes at runtime.
  return builder as unknown as Builder;
}

export function asMiddleware<Middleware, Source = unknown>(
  middleware: Source
): Middleware {
  // oxlint-disable-next-line anti-slop/no-type-assertion, typescript/no-unsafe-type-assertion -- the key is the service this layer builds, and the caller's Middleware type recovers its phantom identity and the hook's requirements.
  return middleware as unknown as Middleware;
}

export function asLayer<LayerType, Source = unknown>(layer: Source): LayerType {
  // oxlint-disable-next-line anti-slop/no-type-assertion, typescript/no-unsafe-type-assertion -- the layer serves exactly the group the API names plus the middleware the hooks build, which is the layer type the caller names.
  return layer as unknown as LayerType;
}

export function asNever<Source = unknown>(value: Source): never {
  // oxlint-disable-next-line anti-slop/no-type-assertion, typescript/no-unsafe-type-assertion -- the callee's parameter type is a conditional narrow enough to accept only never, while the surrounding layer validates the value at runtime.
  return value as unknown as never;
}

export function asSchemaType<SchemaType, Source = unknown>(
  value: Source
): SchemaType {
  // oxlint-disable-next-line anti-slop/no-type-assertion, typescript/no-unsafe-type-assertion -- the value was decoded or encoded by its schema before it crossed this boundary, so the schema's own type is the truthful one.
  return value as unknown as SchemaType;
}

export function asApprovalFlag<Flag, Source = unknown>(flag: Source): Flag {
  // oxlint-disable-next-line anti-slop/no-type-assertion, typescript/no-unsafe-type-assertion -- some() over the same capability tuple computes exactly the literal approval flag the caller's Flag type names.
  return flag as unknown as Flag;
}
