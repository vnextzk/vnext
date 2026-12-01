import { z } from "zod";

export const paymentProviderSchema = z.enum(["creem", "zpay"]);
export const paymentMethodSchema = z.enum(["checkout", "alipay"]);

export const checkoutSchema = z.object({
  plan: z.literal("pro").default("pro"),
  billing_period: z.enum(["monthly", "yearly"]).default("monthly"),
  provider: paymentProviderSchema.optional(),
  payment_method: paymentMethodSchema.optional(),
  payment_type: z.literal("alipay").optional(),
});
