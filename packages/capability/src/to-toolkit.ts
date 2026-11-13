// @effect-diagnostics anyUnknownInErrorContext:off unsafeEffectTypeAssertion:off missingEffectContext:off -- A projection over a heterogeneous list of capabilities erases each one's error and requirement types at the boundary and recovers them for callers through `ToolsOf` / `RequirementsOf`. The three diagnostics above cannot distinguish that boundary from a leak, so they are off for this file only.
import type { Layer } from "effect";
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";

import { asHandler, asHandlers, asToolkit } from "./casts.js";
import type { AnyHandler } from "./casts.js";
import { failureSchemaOf } from "./contract.js";
import type {
  AnyCapability,
  FailureOf,
  InputOf,
  InputSchema,
  NameOf,
  OutputOf,
  PlainSchema,
  RequirementsOf as CapabilityRequirementsOf,
} from "./contract.js";

const toolFor = <
  Name extends string,
  Input extends InputSchema,
  Output extends PlainSchema,
  Failure extends PlainSchema,
>(
  name: Name,
  description: string,
  input: Input,
  output: Output,
  failure: Failure,
  needsApproval: boolean
) =>
  Tool.make(name, {
    description,
    failure,
    needsApproval,
    parameters: input,
    success: output,
  });

export type ToolOf<C> = ReturnType<
  typeof toolFor<NameOf<C>, InputOf<C>, OutputOf<C>, FailureOf<C>>
>;

export type ToolsOf<Caps extends readonly AnyCapability[]> = {
  readonly [C in Caps[number] as NameOf<C>]: ToolOf<C>;
};

export type RequirementsOf<Caps extends readonly AnyCapability[]> =
  CapabilityRequirementsOf<Caps[number]>;

export interface ToolkitProjection<Caps extends readonly AnyCapability[]> {
  readonly toolkit: Toolkit.Toolkit<ToolsOf<Caps>>;
  readonly layer: Layer.Layer<
    Tool.HandlersFor<ToolsOf<Caps>>,
    never,
    RequirementsOf<Caps>
  >;
}

const emptyObjectJsonSchema = {
  additionalProperties: false,
  properties: {},
  type: "object",
} as const;

const hasNoInputFields = (contract: AnyCapability["contract"]) =>
  Object.keys(contract.input.fields).length === 0;

const emptyInputTool = (contract: AnyCapability["contract"]): Tool.Any =>
  Tool.dynamic(contract.name, {
    description: contract.description,
    failure: failureSchemaOf(contract),
    needsApproval: contract.needsApproval,
    parameters: emptyObjectJsonSchema,
    success: contract.output,
  });

const toTool = ({ contract }: AnyCapability) => {
  const tool = hasNoInputFields(contract)
    ? emptyInputTool(contract)
    : toolFor(
        contract.name,
        contract.description,
        contract.input,
        contract.output,
        failureSchemaOf(contract),
        contract.needsApproval
      );

  return tool
    .annotate(Tool.Readonly, contract.annotations.readOnly)
    .annotate(Tool.Destructive, contract.annotations.destructive)
    .annotate(Tool.Idempotent, contract.annotations.idempotent)
    .annotate(Tool.OpenWorld, contract.annotations.openWorld);
};

export const toToolkit = <const Caps extends readonly AnyCapability[]>(
  capabilities: Caps
): ToolkitProjection<Caps> => {
  const made = Toolkit.make(...capabilities.map(toTool));

  const toolkit = asToolkit<ToolsOf<Caps>>(made);

  const layer = toolkit.toLayer(
    Effect.gen(function* buildHandlers() {
      const context = yield* Effect.context<RequirementsOf<Caps>>();

      const handlers: Record<
        string,
        // oxlint-disable-next-line anti-slop/no-unknown-parameters -- The toolkit decodes each tool's parameters before calling; this record erases them because a loop cannot name each capability.
        (parameters: unknown) => Effect.Effect<unknown, unknown>
      > = {};

      for (const capability of capabilities) {
        const run = asHandler<AnyHandler<RequirementsOf<Caps>>>(
          capability.handler
        );

        const decodeEmptyInput = Schema.decodeUnknownEffect(
          capability.contract.input
        );

        handlers[capability.contract.name] = hasNoInputFields(
          capability.contract
        )
          ? (parameters) =>
              decodeEmptyInput(parameters).pipe(
                Effect.orDie,
                Effect.flatMap(run),
                Effect.provideContext(context)
              )
          : (parameters) =>
              run(parameters).pipe(Effect.provideContext(context));
      }

      return asHandlers<Toolkit.HandlersFrom<ToolsOf<Caps>>>(handlers);
    })
  );

  return { layer, toolkit };
};
