import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";

import { asRpcGroup } from "./casts.js";
import { failureSchemaOf } from "./contract.js";
import type {
  AnyContract,
  FailureOf,
  InputOf,
  NameOf,
  OutputOf,
} from "./contract.js";

export type RpcOf<Value> = ReturnType<
  typeof Rpc.make<
    NameOf<Value>,
    InputOf<Value>,
    OutputOf<Value>,
    FailureOf<Value>
  >
>;

export type RpcsOf<Values extends readonly unknown[]> = {
  readonly [K in keyof Values]: RpcOf<Values[K]>;
};

export interface RpcGroupProjection<Contracts extends readonly AnyContract[]> {
  readonly group: RpcGroup.RpcGroup<RpcsOf<Contracts>[number]>;
}

const rpcFor = (contract: AnyContract) =>
  Rpc.make(contract.name, {
    error: failureSchemaOf(contract),
    payload: contract.input,
    success: contract.output,
  });

export const toRpcGroup = <const Contracts extends readonly AnyContract[]>(
  contracts: Contracts
): RpcGroupProjection<Contracts> => {
  const group = asRpcGroup<RpcsOf<Contracts>[number]>(
    RpcGroup.make(...contracts.map(rpcFor))
  );

  return { group };
};
