import { z } from "zod";

export const RubricSeveritySchema = z.enum([
  "low",
  "medium",
  "high",
]);

export const RubricCategoryIdSchema = z.enum([
  "documentation",
  "security",
  "design",
  "completeness",
]);

export const RubricRuleSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[A-Z]{3}-\d{2}$/),
  title: z.string().trim().min(1),
  severity: RubricSeveritySchema,
  description: z.string().trim().min(1),
  example: z.string().trim().min(1),
});

export const RubricCategorySchema = z.object({
  id: RubricCategoryIdSchema,
  name: z.string().trim().min(1),
  rules: z.array(RubricRuleSchema).min(1),
});

export const RubricSchema = z
  .object({
    version: z.string().trim().min(1),
    description: z.string().trim().min(1),
    categories: z
      .array(RubricCategorySchema)
      .min(1),
  })
  .superRefine(({ categories }, context) => {
    const categoryIds = new Set<string>();
    const ruleIds = new Set<string>();

    for (
      const [categoryIndex, category]
      of categories.entries()
    ) {
      if (categoryIds.has(category.id)) {
        context.addIssue({
          code: "custom",
          path: [
            "categories",
            categoryIndex,
            "id",
          ],
          message:
            `Duplicate category id: ${category.id}`,
        });
      }

      categoryIds.add(category.id);

      for (
        const [ruleIndex, rule]
        of category.rules.entries()
      ) {
        if (ruleIds.has(rule.id)) {
          context.addIssue({
            code: "custom",
            path: [
              "categories",
              categoryIndex,
              "rules",
              ruleIndex,
              "id",
            ],
            message:
              `Duplicate rule id: ${rule.id}`,
          });
        }

        ruleIds.add(rule.id);
      }
    }
  });

export type RubricSeverity = z.infer<
  typeof RubricSeveritySchema
>;

export type RubricCategoryId = z.infer<
  typeof RubricCategoryIdSchema
>;

export type RubricRule = z.infer<
  typeof RubricRuleSchema
>;

export type RubricCategory = z.infer<
  typeof RubricCategorySchema
>;

export type Rubric = z.infer<
  typeof RubricSchema
>;