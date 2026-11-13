import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

type TypeAssertion = ESTree.TSAsExpression | ESTree.TSTypeAssertion;

const isConstAssertion = (node: TypeAssertion): boolean =>
  node.typeAnnotation.type === "TSTypeReference" &&
  node.typeAnnotation.typeName.type === "Identifier" &&
  node.typeAnnotation.typeName.name === "const";

/** Reject every type assertion except `as const`, which claims nothing. */
export const noTypeAssertionRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow TypeScript type assertions so every claim about a value is checked by the compiler instead of written by hand.",
    },
    messages: {
      typeAssertion:
        "This type assertion asks the compiler to trust a claim nothing checks, and a wrong claim ships as a runtime failure. Fix: keep the value's real type, prove it by decoding with its schema, or write the one boundary claim in `packages/capability/src/casts.ts`, where each claim has a name and a reason.",
    },
  },
  createOnce(context) {
    const check = (node: TypeAssertion) => {
      if (isConstAssertion(node)) return;

      context.report({ messageId: "typeAssertion", node });
    };

    return {
      TSAsExpression: check,
      TSTypeAssertion: check,
    };
  },
});
